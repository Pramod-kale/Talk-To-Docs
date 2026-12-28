import { setTimeout as sleep } from "node:timers/promises";
import { loadWorkerConfig } from "../config.js";
import { createUserDatabase } from "../db/client.js";
import { ollamaScanReader } from "../reading/scans.js";
import { LEASE_SECONDS, readVersion } from "./read-version.js";

const POLL_MS = 1000;

const config = loadWorkerConfig();
const db = createUserDatabase(config.DATABASE_URL);
const readScan = ollamaScanReader(config.OLLAMA_URL, config.READER_MODEL);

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
    if (claim) await readVersion(db, readScan, claim);
    else await sleep(POLL_MS, undefined, { signal: stop.signal }).catch(() => {});
  } catch (error) {
    console.error("Worker error:", (error as Error).name);
    await sleep(5000, undefined, { signal: stop.signal }).catch(() => {});
  }
}
await db.close();
