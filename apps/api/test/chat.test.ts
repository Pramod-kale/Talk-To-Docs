import pg from "pg";
import { afterAll, beforeEach, describe, expect, inject, test } from "vitest";
import type { Models } from "../src/answering/answer.js";
import { ModelUnavailableError } from "../src/models/ollama.js";
import { answerClaimed } from "../src/worker/answer-claimed.js";
import { LEASE_SECONDS } from "../src/worker/lease.js";
import { readVersion } from "../src/worker/read-version.js";
import { fakeEmbed, signUp, startApp } from "./helpers.js";

const { app, db, close } = startApp();
const admin = new pg.Pool({ connectionString: inject("urls").admin });
afterAll(() => Promise.all([close(), admin.end()]));

type User = Awaited<ReturnType<typeof signUp>>;
let ana: User;
let documentId: string;

beforeEach(async () => {
  ana = await signUp(app, "ana");
  documentId = await addText(ana, "Lease", "The notice period for the lease is ninety days.");
});

async function addText(user: User, name: string, text: string) {
  const res = await user.agent.post("/api/documents").attach("file", Buffer.from(text), `${name}.txt`);
  const id = res.body.document.id as string;
  for (;;) {
    const claim = await db.claimNextVersion(LEASE_SECONDS);
    if (!claim) break;
    await readVersion(db, { embed: fakeEmbed, readScan: async () => ({ blocks: [] }) }, claim);
  }
  // Another test may have taken it first.
  await expect.poll(async () => (await user.agent.get(`/api/documents/${id}`)).body.document.status).toBe("ready");
  return id;
}

/** Stand-ins: the writer quotes the first source, and the reviewer agrees. */
function models({ found = true, onWrite = async () => {}, rewrite = "" } = {}) {
  const prompts: string[] = [];
  const chat: Models["ollama"]["chat"] = async ({ model, messages }) => {
    const prompt = messages.map((m) => m.content).join("\n");
    prompts.push(prompt);
    const reply = (value: unknown) => ({ text: JSON.stringify(value), cutOff: false });
    if (prompt.startsWith("You prepare questions")) return reply({ question: rewrite });
    if (model === "reviewer") {
      return reply({ statements: [{ statement: 1, reason: "", supported: true }], answersQuestion: { reason: "", yes: true } });
    }
    await onWrite();
    return reply(found ? { statements: [{ text: "Notice is ninety days.", sources: [1] }], found } : { statements: [], found });
  };
  return { prompts, embed: fakeEmbed, writer: "writer", reviewer: "reviewer", ollama: { chat } };
}

const ask = async (user: User, question: string, conversation?: string) => {
  const res = await user.agent.post(conversation ? `/api/conversations/${conversation}/questions` : "/api/conversations").send({ question });
  expect(res.status, res.text).toBe(201);
  return conversation ?? (res.body.conversation.id as string);
};
const answerNext = async (using: Parameters<typeof answerClaimed>[1] = models()) =>
  answerClaimed(db, using, (await db.claimNextQuestion(LEASE_SECONDS))!);
const conversation = async (user: User, id: string) => (await user.agent.get(`/api/conversations/${id}`)).body;

test("a question is answered with the quote, page and document it rests on", async () => {
  const id = await ask(ana, "What is the notice period?");
  expect((await conversation(ana, id)).questions[0]).toMatchObject({ status: "queued" });
  await answerNext();
  expect((await conversation(ana, id)).questions).toMatchObject([
    {
      status: "answered",
      statements: ["Notice is ninety days."],
      citations: [{ statement: 0, page: 1, documentId, documentName: "Lease", isCurrent: true, quote: "The notice period for the lease is ninety days." }],
    },
  ]);
});

test("without an answer, the closest sections are shown", async () => {
  const id = await ask(ana, "What is the notice period for parking?");
  await answerNext(models({ found: false }));
  const [question] = (await conversation(ana, id)).questions;
  expect(question).toMatchObject({ status: "not_found", statements: null, citations: [{ statement: null, documentName: "Lease" }] });
});

test("a follow-up is written out in full, and the user can see how", async () => {
  const id = await ask(ana, "What is the notice period?");
  await answerNext();
  await ask(ana, "And for the lease?", id);
  const using = models({ rewrite: "What is the notice period for the lease?" });
  await answerNext(using);
  expect(using.prompts[0]).toContain("Answer: Notice is ninety days.");
  expect((await conversation(ana, id)).questions[1].searchedFor).toBe("What is the notice period for the lease?");
});

describe("deleting a document", () => {
  test("clears every answer taken from it, and keeps the others", async () => {
    const cited = await ask(ana, "What is the notice period?");
    await answerNext();
    const closest = await ask(ana, "Notice for parking?");
    await answerNext(models({ found: false }));
    const other = await addText(ana, "Policy", "Holiday requests need manager approval.");
    const unrelated = await ask(ana, "holiday requests manager approval");
    await answerNext(models({ found: true }));
    expect((await conversation(ana, unrelated)).questions[0].citations[0].documentId).toBe(other);

    await ana.agent.delete(`/api/documents/${documentId}`);
    for (const id of [cited, closest]) {
      expect((await conversation(ana, id)).questions[0]).toMatchObject({ status: "removed", statements: null, searchedFor: null, citations: [] });
    }
    expect((await conversation(ana, unrelated)).questions[0].status).toBe("answered");
    const { rows } = await admin.query("select from citations where user_id = $1 and quote like '%ninety%'", [ana.id]);
    expect(rows).toHaveLength(0);
  });

  test("while its answer is being written leaves no answer behind", async () => {
    const id = await ask(ana, "What is the notice period?");
    await answerNext(models({ onWrite: async () => void (await ana.agent.delete(`/api/documents/${documentId}`)) }));
    expect((await conversation(ana, id)).questions[0]).toMatchObject({ status: "queued", statements: null });
    await answerNext();
    expect((await conversation(ana, id)).questions[0]).toMatchObject({ status: "not_found", citations: [] });
  });

  test("works through deleting the account too", async () => {
    await ask(ana, "What is the notice period?");
    await answerNext();
    expect((await ana.agent.post("/api/auth/delete-user").send({ password: "correct horse battery" })).status).toBe(200);
    const { rows } = await admin.query("select from questions where user_id = $1", [ana.id]);
    expect(rows).toHaveLength(0);
  });
});

test("another person can't read, continue, retry or delete a conversation", async () => {
  const ben = await signUp(app, "ben");
  await addText(ben, "Mine", "Something else entirely.");
  const id = await ask(ana, "What is the notice period?");
  const { questions } = await conversation(ana, id);
  const url = `/api/conversations/${id}`;
  for (const attempt of [
    ben.agent.get(url),
    ben.agent.post(`${url}/questions`).send({ question: "And?" }),
    ben.agent.post(`${url}/questions/${questions[0].id}/retry`),
    ben.agent.delete(url),
  ]) {
    expect((await attempt).status).toBe(404);
  }
  expect((await ben.agent.get("/api/conversations")).body.conversations).toEqual([]);
  await answerNext();
  expect((await ana.agent.delete(url)).status).toBe(204);
  expect((await ana.agent.get(url)).status).toBe(404);
});

test("if the models are not running the user is told, and can try again", async () => {
  const id = await ask(ana, "What is the notice period?");
  const off = models();
  off.ollama.chat = async () => {
    throw new ModelUnavailableError();
  };
  await answerNext(off);
  const [question] = (await conversation(ana, id)).questions;
  expect(question).toMatchObject({ status: "failed", error: expect.stringContaining("Ollama") });
  expect((await ana.agent.post(`/api/conversations/${id}/questions/${question.id}/retry`)).status).toBe(202);
  await answerNext();
  expect((await conversation(ana, id)).questions[0]).toMatchObject({ status: "answered", error: null });
});

test("questions are refused when empty, too long, too many, or with nothing to search", async () => {
  const post = (user: User, question: unknown) => user.agent.post("/api/conversations").send({ question });
  expect((await post(ana, "  ")).status).toBe(400);
  expect((await post(ana, "a".repeat(1001))).status).toBe(400);
  expect((await post(await signUp(app, "new"), "Anything?")).body.error).toContain("Upload a document first");
  for (const i of [1, 2, 3]) await ask(ana, `Question ${i}?`);
  expect((await post(ana, "One more?")).status).toBe(429);
  for (let i = 0; i < 3; i++) await answerNext();
});
