import pg from "pg";
import { afterAll, beforeEach, describe, expect, inject, test } from "vitest";
import type { Models } from "../src/answering/answer.js";
import { withoutVersionMarks } from "../src/routes/upload.js";
import { ModelUnavailableError } from "../src/models/ollama.js";
import { answerClaimed } from "../src/worker/answer-claimed.js";
import { LEASE_SECONDS } from "../src/worker/lease.js";
import { readVersion } from "../src/worker/read-version.js";
import { client, fakeEmbed, signUp, startApp } from "./helpers.js";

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
  await readAll();
  // Another test may have taken it first.
  await expect.poll(async () => (await user.agent.get(`/api/documents/${id}`)).body.document.status).toBe("ready");
  return id;
}

async function readAll() {
  for (;;) {
    const claim = await db.claimNextVersion(LEASE_SECONDS);
    if (!claim) return;
    await readVersion(db, { embed: fakeEmbed, readScan: async () => ({ blocks: [] }) }, claim);
  }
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
      return reply({
        statements: [{ statement: 1, statementSays: "", sourceSays: "", supported: true }],
        questionAsks: "",
        answerGives: "",
        answersQuestion: true,
      });
    }
    await onWrite();
    return reply({ notes: "", statements: found ? [{ text: "Notice is ninety days.", sources: [1] }] : [], found });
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

describe("a new version", () => {
  const newVersion = (user: User, text: string, id = documentId) =>
    user.agent.post(`/api/documents/${id}/versions`).attach("file", Buffer.from(text), "Lease v2.txt");
  const detail = async () => (await ana.agent.get(`/api/documents/${documentId}`)).body;
  /** What the writer model is shown for a question. */
  const sourcesFor = async (question: string) => {
    const using = models();
    await ask(ana, question);
    await answerNext(using);
    return using.prompts.join("\n");
  };

  test("replaces the old one in search at once, before it is read", async () => {
    await addText(ana, "Policy", "Holiday requests need manager approval.");
    expect((await newVersion(ana, "The notice period for the lease is sixty days.")).status).toBe(201);
    expect(await sourcesFor("What is the notice period for the lease?")).not.toContain("lease is ninety");
    await readAll();
    const prompts = await sourcesFor("What is the notice period for the lease?");
    expect(prompts).toContain("sixty");
    expect(prompts).not.toContain("lease is ninety");
  });

  test("marks earlier answers, and keeps them out of follow-ups", async () => {
    const id = await ask(ana, "What is the notice period?");
    await answerNext();
    await newVersion(ana, "The notice period for the lease is sixty days.");
    await readAll();
    expect((await conversation(ana, id)).questions[0].citations[0]).toMatchObject({ isCurrent: false, version: 1 });
    await ask(ana, "What is the notice period for the lease?", id);
    const using = models();
    await answerNext(using);
    // The first request is already the answer: there is no earlier answer left to refer to.
    expect(using.prompts[0]).toContain("You answer questions");
    expect(using.prompts[0]).not.toContain("ninety");
  });

  test("can be undone by the user, and the earlier text answers again", async () => {
    await newVersion(ana, "The notice period for the lease is sixty days.");
    await readAll();
    const { versions } = await detail();
    expect(versions).toMatchObject([{ number: 2, isCurrent: true }, { number: 1, isCurrent: false, status: "ready" }]);
    const old = await ana.agent.get(`/api/documents/${documentId}/pages/1?version=1`);
    expect(JSON.stringify(old.body)).toContain("ninety");
    expect((await ana.agent.post(`/api/documents/${documentId}/versions/${versions[1].id}/restore`)).status).toBe(200);
    expect((await detail()).document.version).toBe(1);
    expect(await sourcesFor("What is the notice period for the lease?")).toContain("lease is ninety");
  });

  test("takes a file that is still being read away from the worker", async () => {
    await newVersion(ana, "The notice period for the lease is sixty days.");
    const claim = (await db.claimNextVersion(LEASE_SECONDS))!;
    await newVersion(ana, "The notice period for the lease is thirty days.");
    await readVersion(db, { embed: fakeEmbed, readScan: async () => ({ blocks: [] }) }, claim);
    await readAll();
    const { versions } = await detail();
    expect(versions.map((v: { status: string }) => v.status)).toEqual(["ready", "queued", "ready"]);
    await ana.agent.post(`/api/documents/${documentId}/versions/${versions[1].id}/restore`);
    await readAll();
    expect(await sourcesFor("What is the notice period for the lease?")).toContain("sixty");
  });

  test("is suggested for a file with nearly the same name", async () => {
    const upload = (path: string, text: string) =>
      ana.agent.post(path).attach("file", Buffer.from(text), "lease_FINAL (2).txt");
    expect((await upload("/api/documents", "Sixty days.")).body).toMatchObject({ newVersionOf: documentId });
    expect((await upload("/api/documents?separate=true", "Sixty days.")).status).toBe(201);
    await readAll();
    for (const name of ["Lease v2 (final)", "lease (1)", "LEASE_rev-3", "Lease version 2.1"]) {
      expect(withoutVersionMarks(name)).toBe("lease");
    }
    expect(withoutVersionMarks("Report 2025")).not.toBe(withoutVersionMarks("Report 2024"));
  });

  test("goes away with the document, with the answers of every version", async () => {
    const id = await ask(ana, "What is the notice period?");
    await answerNext();
    await ask(ana, "And for the lease?", id);
    await answerNext(models({ rewrite: "Is the notice period for the lease ninety days?" }));
    await newVersion(ana, "The notice period for the lease is sixty days.");
    await readAll();
    expect((await detail()).answerCount).toBe(2);
    await ana.agent.delete(`/api/documents/${documentId}`);
    const { questions } = await conversation(ana, id);
    expect(questions).toMatchObject([
      { status: "removed", searchedFor: null },
      { status: "removed", searchedFor: null },
    ]);
  });

  test("can't be added or restored by another person", async () => {
    const ben = await signUp(app, "ben");
    expect((await newVersion(ben, "Mine now.")).status).toBe(404);
    await newVersion(ana, "The notice period for the lease is sixty days.");
    await readAll();
    const { versions } = await detail();
    expect((await ben.agent.post(`/api/documents/${documentId}/versions/${versions[1].id}/restore`)).status).toBe(404);
    expect((await detail()).document.version).toBe(2);
  });
});

describe("replying to a part of an answer", () => {
  const replyTo = "Notice is  ninety\ndays";
  const reply = (id: string, body: object, user = ana) =>
    user.agent.post(`/api/conversations/${id}/questions`).send({ question: "Is that long?", ...body });
  const answered = async () => {
    const id = await ask(ana, "What is the notice period?");
    await answerNext();
    return id;
  };

  test("shows the part above the question, and gives it to the model as material", async () => {
    const id = await answered();
    expect((await reply(id, { replyTo })).status).toBe(201);
    const using = models({ rewrite: "Is a notice period of ninety days long?" });
    await answerNext(using);
    expect(using.prompts[0]).toContain("The part of an answer that the user picked: Notice is ninety days");
    expect((await conversation(ana, id)).questions[1]).toMatchObject({
      replyTo: "Notice is ninety days",
      searchedFor: "Is a notice period of ninety days long?",
    });
  });

  test("is refused for words that are in no answer of this conversation", async () => {
    const id = await answered();
    const other = await ask(ana, "Anything else?");
    expect((await reply(id, { replyTo: "Notice is ten days" })).status).toBe(409);
    expect((await reply(other, { replyTo })).status).toBe(409);
    expect((await reply(id, { replyTo: "a".repeat(1001) })).status).toBe(400);
    await answerNext();
  });

  test("goes away when the document of that answer is deleted", async () => {
    const id = await answered();
    await reply(id, { replyTo });
    await ana.agent.delete(`/api/documents/${documentId}`);
    expect((await conversation(ana, id)).questions).toMatchObject([{ status: "removed" }, { replyTo: null }]);
    const { rows } = await admin.query("select from questions where user_id = $1 and reply_to is not null", [ana.id]);
    expect(rows).toHaveLength(0);
    await answerNext();
  });

  test("saved at the moment of deleting is cleared too", async () => {
    const id = await answered();
    const { rows: [first] } = await admin.query("select id from questions where conversation_id = $1", [id]);
    // Holds the same lock as a reply that is just being saved.
    const saving = await admin.connect();
    await saving.query("begin");
    await saving.query("select from questions where id = $1 for share", [first.id]);
    await saving.query(
      "insert into questions (conversation_id, user_id, text, reply_to) values ($1, $2, 'Is that long?', 'ninety days')",
      [id, ana.id],
    );
    const deleting = ana.agent.delete(`/api/documents/${documentId}`).then((res) => res.status);
    await expect
      .poll(async () => (await admin.query("select from pg_stat_activity where wait_event_type = 'Lock'")).rowCount)
      .toBeGreaterThan(0);
    await saving.query("commit");
    saving.release();
    expect(await deleting).toBe(204);
    expect((await conversation(ana, id)).questions[1].replyTo).toBeNull();
    await answerNext();
  });

  test("is not used once the document has been replaced", async () => {
    const id = await answered();
    await reply(id, { replyTo });
    await ana.agent
      .post(`/api/documents/${documentId}/versions`)
      .attach("file", Buffer.from("The notice period for the lease is sixty days."), "Lease v2.txt");
    await readAll();
    const using = models();
    await answerNext(using);
    expect(using.prompts.join("\n")).not.toContain("ninety days");
    expect((await reply(id, { replyTo })).status).toBe(409);
  });
});

test("bold and italic are kept beside the text, and the models get only the text", async () => {
  const marks = [{ start: 12, end: 18, style: "bold" }];
  const post = (body: object) => ana.agent.post("/api/conversations").send({ question: "What is the notice period?", ...body });
  const id = (await post({ marks })).body.conversation.id;
  const odd = (await post({ marks: [{ start: 1, end: 2, style: "<script>" }] })).body.conversation.id;
  const using = models();
  await answerNext(using);
  await answerNext(using);
  expect((await conversation(ana, id)).questions[0]).toMatchObject({ text: "What is the notice period?", marks });
  expect((await conversation(ana, odd)).questions[0].marks).toBeNull();
  expect(using.prompts[0]).toContain("Question: What is the notice period?");
});

test("deleting all chats or emptying the data store touches only the user's own", async () => {
  const ben = await signUp(app, "ben");
  await addText(ben, "Policy", "Holiday requests need manager approval.");
  const bens = await ask(ben, "holiday requests manager approval");
  await answerNext();
  const anas = await ask(ana, "What is the notice period?");
  await answerNext();

  expect((await ana.agent.delete("/api/documents")).status).toBe(204);
  expect((await ana.agent.get("/api/documents")).body.documents).toEqual([]);
  expect((await conversation(ana, anas)).questions[0]).toMatchObject({ status: "removed", statements: null, citations: [] });
  expect((await ana.agent.delete("/api/conversations")).status).toBe(204);
  expect((await ana.agent.get("/api/conversations")).body.conversations).toEqual([]);
  for (const table of ["documents", "version_files", "pages", "passages", "conversations", "questions", "citations"]) {
    const { rows } = await admin.query(`select from ${table} where user_id = $1`, [ana.id]);
    expect(rows, table).toHaveLength(0);
  }

  expect((await ben.agent.get("/api/documents")).body.documents).toHaveLength(1);
  expect((await conversation(ben, bens)).questions[0].status).toBe("answered");
});

test("the settings page gets the names of the models, but only after signing in", async () => {
  expect((await ana.agent.get("/api/models")).body).toEqual({ writer: "writer", reviewer: "reviewer", reader: "reader" });
  expect((await client(app).get("/api/models")).status).toBe(401);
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
    ben.agent.post(`${url}/questions`).send({ question: "And?", replyTo: "Notice" }),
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
