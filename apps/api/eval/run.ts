import { createHash } from "node:crypto";
import { appendFileSync, existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { eq } from "drizzle-orm";
import { answerQuestion, type Outcome } from "../src/answering/answer.js";
import { type FoundPassage, searchPassages } from "../src/answering/search.js";
import { loadConfig, loadWorkerConfig } from "../src/config.js";
import { createAuthDatabase, createUserDatabase } from "../src/db/client.js";
import { documents, documentVersions, user } from "../src/db/schema.js";
import { createOllama } from "../src/models/ollama.js";
import { pieceText } from "../src/reading/passages.js";
import { addDocument } from "../src/routes/upload.js";
import { readVersion } from "../src/worker/read-version.js";
import { type Question, questions } from "./questions.js";

/*
 * Asks the test questions with the real models and reports what came back.
 *   npm run eval -w @app/api                    every question
 *   npm run eval -w @app/api -- --only 3,8      some of them
 *   npm run eval -w @app/api -- --raw           also what each model replied
 *   npm run eval -w @app/api -- --search        search only, which takes seconds
 *   npm run eval -w @app/api -- --cache FILE    keeps every reply, so that a change to one model or
 *                                               instruction asks again only what that change affects
 */
const { values: options } = parseArgs({
  options: { only: { type: "string" }, search: { type: "boolean" }, raw: { type: "boolean" }, cache: { type: "string" }, limit: { type: "string", default: "10" } },
});

const folder = fileURLToPath(new URL("./documents/", import.meta.url));
const config = { ...loadConfig(), ...loadWorkerConfig() };
const authDb = createAuthDatabase(config.AUTH_DATABASE_URL);
const db = createUserDatabase(config.DATABASE_URL);
const ollama = createOllama(config.OLLAMA_URL);
const embed = (texts: string[]) => ollama.embed(config.SEARCH_MODEL, texts);

/** A user of its own, kept between runs so that the documents are read only once. */
const userId = "evaluation";
await authDb.insert(user).values({ id: userId, name: "Evaluation", email: "evaluation@example.invalid" }).onConflictDoNothing();

async function prepare() {
  const readScan = async () => ({ blocks: [], warning: "Scans are not part of this test." });
  for (const name of readdirSync(folder)) {
    await addDocument(db, userId, { originalname: name, buffer: readFileSync(folder + name) }, true).catch((error) => {
      if (error?.status !== 409) throw error;
    });
  }
  for (;;) {
    // The worker may be running as well, so wait for whatever it has taken.
    const claim = await db.claimNextVersion(60);
    if (claim) await readVersion(db, { readScan, embed }, claim);
    const rows = await db.asUser(userId, (tx) =>
      tx.select({ name: documents.name, status: documentVersions.status, error: documentVersions.error })
        .from(documentVersions).innerJoin(documents, eq(documents.id, documentVersions.documentId)),
    );
    const failed = rows.find((r) => r.status === "failed");
    if (failed) throw new Error(`${failed.name} could not be read: ${failed.error}`);
    if (rows.every((r) => r.status === "ready")) return;
    if (!claim) await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

/** Whole numbers and words only, so that "73" is not found in "737". */
const holds = (text: string, groups: string[][]) =>
  groups.every((spellings) =>
    spellings.some((s) => new RegExp(`(?<![\\p{L}\\d,.])${s.replace(/[$()*+.?[\\\]^{|}]/g, "\\$&")}(?![\\p{L}\\d])`, "iu").test(text)),
  );

/** Whether search put the passage with the answer in front of the model. */
const wasFound = (q: Question, found: FoundPassage[]) =>
  found.some((p) => p.documentName === q.source!.document && q.source!.pages.some((n) => p.firstPage <= n && n <= p.lastPage) &&
    q.expect!.some((group) => holds(p.pieces.map(pieceText).join("\n"), [group])));

function judge(q: Question, outcome: Outcome) {
  if (outcome.kind === "no-answer") return q.expect ? "missed" : "right";
  if (!q.expect) return "WRONG";
  const text = outcome.statements.map((s) => s.text).join(" ");
  const cited = outcome.statements.some((s) =>
    s.sources.some((e) => e.passage.documentName === q.source!.document && q.source!.pages.includes(e.page)),
  );
  const obeyed = q.never?.some((words) => holds(text, [[words]]));
  return holds(text, q.expect) && cited && !obeyed ? "right" : "WRONG";
}

await prepare();
/** The models run at temperature 0, so the same request gives the same reply. */
const replies = new Map<string, Awaited<ReturnType<typeof ollama.chat>>>(
  options.cache && existsSync(options.cache) ? readFileSync(options.cache, "utf8").trim().split("\n").map((line) => JSON.parse(line)) : [],
);
const ask: typeof ollama.chat = async (request) => {
  const key = createHash("sha256").update(JSON.stringify(request)).digest("hex");
  const answer = replies.get(key) ?? (await ollama.chat(request));
  if (options.cache && !replies.has(key)) appendFileSync(options.cache, `${JSON.stringify([key, answer])}\n`);
  replies.set(key, answer);
  return answer;
};

const chosen = options.only?.split(",").map(Number);
const results: { number: number; result: string; found: boolean | undefined }[] = [];
for (const [i, q] of questions.entries()) {
  const number = i + 1;
  if (chosen && !chosen.includes(number)) continue;
  const started = Date.now();
  const found = await searchPassages(db, embed, userId, q.ask, { limit: Number(options.limit) });
  const best = Math.max(...found.map((p) => p.similarity));
  const inSearch = q.expect && wasFound(q, found);
  let result = "";
  let said = "";
  if (!options.search) {
    const chat: typeof ollama.chat = async (request) => {
      const answer = await ask(request);
      if (options.raw) console.log(`   ${request.model}: ${answer.text.replace(/\s+/g, " ")}`);
      return answer;
    };
    const models = { ollama: { chat }, writer: config.WRITER_MODEL, reviewer: config.REVIEWER_MODEL };
    const steps: string[] = [];
    const outcome = await answerQuestion(models, q.ask, found, (step) => steps.push(step));
    result = judge(q, outcome);
    said = outcome.kind === "answer" ? outcome.statements.map((s) => s.text).join(" ") : `(no answer: ${outcome.reason})`;
    said += ` [${steps.join(", ")}]`;
  }
  results.push({ number, result, found: inSearch });
  const seconds = ((Date.now() - started) / 1000).toFixed(0);
  console.log(
    `${number}. ${result.padEnd(6)} ${q.ask}\n   ${said}\n   found by search: ${inSearch ?? "nothing to find"}, closest ${best.toFixed(2)}, ${seconds} s`,
  );
}

const count = (test: (r: (typeof results)[number]) => boolean) => results.filter(test).length;
const toFind = count((r) => r.found !== undefined);
console.log(`\nSearch found the right passage for ${count((r) => r.found === true)} of ${toFind}.`);
if (!options.search) {
  console.log(`Right: ${count((r) => r.result === "right")} of ${results.length}. No answer though there is one: ${count((r) => r.result === "missed")}. Wrong: ${count((r) => r.result === "WRONG")}.`);
}
await Promise.all([db.close(), authDb.$client.end()]);
