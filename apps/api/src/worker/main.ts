import { setTimeout as sleep } from "node:timers/promises";
import { loadWorkerConfig } from "../config.js";
import { createUserDatabase } from "../db/client.js";
import { createOllama } from "../models/ollama.js";
import { scanReader } from "../reading/scans.js";
import { LEASE_SECONDS, type ReadingModels, readVersion } from "./read-version.js";

const POLL_MS = 1000;

const config = loadWorkerConfig();
const db = createUserDatabase(config.DATABASE_URL);
const ollama = createOllama(config.OLLAMA_URL);
const models: ReadingModels = {
  readScan: scanReader(ollama, config.READER_MODEL),
  embed: (texts) => ollama.embed(config.SEARCH_MODEL, texts),
};

const stop = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    stop.abort();
    // Reading can take minutes. Whatever is unfinished is picked up again later.
    setTimeout(() => process.exit(0), 5000).unref();
  });
}

console.log("Worker is waiting for files.");
while (!stop.signal.aborted) {
  try {
    const claim = await db.claimNextVersion(LEASE_SECONDS);
    if (claim) await readVersion(db, models, claim);
    else await sleep(POLL_MS, undefined, { signal: stop.signal }).catch(() => {});
  } catch (error) {
    console.error("Worker error:", (error as Error).name);
    await sleep(5000, undefined, { signal: stop.signal }).catch(() => {});
  }
}
await db.close();
