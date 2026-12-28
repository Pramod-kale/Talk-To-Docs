import { setTimeout as sleep } from "node:timers/promises";
import type { Embed } from "../answering/search.js";
import { loadWorkerConfig } from "../config.js";
import { createUserDatabase } from "../db/client.js";
import { createOllama } from "../models/ollama.js";
import { scanReader } from "../reading/scans.js";
import { answerClaimed } from "./answer-claimed.js";
import { describeError, LEASE_SECONDS } from "./lease.js";
import { readVersion } from "./read-version.js";

const POLL_MS = 1000;

const config = loadWorkerConfig();
const db = createUserDatabase(config.DATABASE_URL);
const ollama = createOllama(config.OLLAMA_URL);
const embed: Embed = (texts) => ollama.embed(config.SEARCH_MODEL, texts);
const readingModels = { readScan: scanReader(ollama, config.READER_MODEL), embed };
const answeringModels = { ollama, embed, writer: config.WRITER_MODEL, reviewer: config.REVIEWER_MODEL };

const stop = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    stop.abort();
    // Reading and answering can take minutes. Whatever is unfinished is picked up again later.
    setTimeout(() => process.exit(0), 5000).unref();
  });
}

/** Takes one piece of work after another until the worker is stopped. */
async function keepWorking<T>(claim: () => Promise<T | undefined>, work: (claimed: T) => Promise<void>) {
  const pause = (ms: number) => sleep(ms, undefined, { signal: stop.signal }).catch(() => {});
  while (!stop.signal.aborted) {
    try {
      const claimed = await claim();
      if (claimed) await work(claimed);
      else await pause(POLL_MS);
    } catch (error) {
      console.error("Worker error:", describeError(error));
      await pause(5000);
    }
  }
}

console.log("Worker is waiting for files and questions.");
// Side by side, so a question doesn't wait for a long file.
await Promise.all([
  keepWorking(() => db.claimNextVersion(LEASE_SECONDS), (claim) => readVersion(db, readingModels, claim)),
  keepWorking(() => db.claimNextQuestion(LEASE_SECONDS), (claim) => answerClaimed(db, answeringModels, claim)),
]);
await db.close();
