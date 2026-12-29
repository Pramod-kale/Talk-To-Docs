import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { MAX_DOCUMENTS, MAX_FILE_SIZE } from "../src/routes/upload.js";
import { docx, pdf } from "./files.js";
import { addDocument, signUp, startApp } from "./helpers.js";

const { app, db, close } = startApp();
afterAll(close);

type User = Awaited<ReturnType<typeof signUp>>;
let ana: User;
let ben: User;
beforeAll(async () => {
  ana = await signUp(app, "ana");
  ben = await signUp(app, "ben");
});

const onePage = (text: string) => pdf([{ texts: [{ x: 50, y: 50, text }] }]);
const upload = (user: User, data: Buffer, name: string) =>
  user.agent.post("/api/documents").attach("file", data, { filename: name });

test("PDF, Word and text files are accepted and wait to be read", async () => {
  const files: [Buffer, string, string][] = [
    [onePage("one"), "Q3 résumé.pdf", "pdf"],
    [await docx("<w:p/>"), "notes.docx", "docx"],
    [Buffer.from("# Héllo"), "readme.md", "text"],
  ];
  for (const [data, name, kind] of files) {
    const res = await upload(ana, data, name);
    expect(res.status, name).toBe(201);
    const { body } = await ana.agent.get(`/api/documents/${res.body.document.id}`);
    expect(body.document).toMatchObject({ name: name.replace(/\.\w+$/, ""), kind, status: "queued", version: 1 });
  }
});

describe("refused with a reason", () => {
  test.each([
    ["an empty file", Buffer.alloc(0), "empty.pdf", 400, "empty"],
    ["a picture named .pdf", Buffer.from("\x89PNG\r\n\x1a\n"), "fake.pdf", 415, "can't be read"],
    ["a program named .txt", Buffer.from([0x4d, 0x5a, 0, 0, 0xff]), "run.txt", 415, "can't be read"],
    ["an old Word file", Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 1, 2]), "old.doc", 415, ".docx"],
    ["a file that is too large", Buffer.alloc(MAX_FILE_SIZE + 1, "a"), "big.txt", 413, "25 MB"],
  ])("%s", async (_, data, name, status, message) => {
    const res = await upload(ana, data, name);
    expect(res.status).toBe(status);
    expect(res.body.error).toContain(message);
  });

  test("a request with no file, and one with two", async () => {
    expect((await ana.agent.post("/api/documents")).status).toBe(400);
    const two = await upload(ana, onePage("two a"), "a.pdf").attach("file", onePage("two b"), "b.pdf");
    expect(two.status).toBe(400);
  });

  test("the same file twice, even at the same moment, but not for another user", async () => {
    const data = onePage("twice");
    const results = await Promise.all([1, 2, 3].map((i) => upload(ana, data, `copy ${i}.pdf`)));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    const refused = results.find((r) => r.status === 409)!;
    expect(refused.body.documentId).toBe(results.find((r) => r.status === 201)!.body.document.id);
    expect((await upload(ben, data, "same.pdf")).status).toBe(201);
  });

  test("more documents than the data store holds", async () => {
    const cy = await signUp(app, "cy");
    for (let i = 0; i < MAX_DOCUMENTS; i++) await addDocument(db, cy.id, `Document ${i}`);
    const res = await upload(cy, onePage("one too many"), "more.pdf");
    expect(res.status).toBe(409);
    expect(res.body.error).toContain("full");
  });
});

test("the file comes back unchanged, as its real type and under a safe name", async () => {
  const data = onePage("round trip");
  const { body } = await upload(ana, data, "it's \"mine\"\r\nX-Bad: 1.pdf");
  const res = await ana.agent.get(`/api/documents/${body.document.id}/file`).buffer(true);
  expect(Buffer.compare(res.body, data)).toBe(0);
  expect(res.headers).toMatchObject({ "content-type": "application/pdf", "x-content-type-options": "nosniff" });
  expect(res.headers["cache-control"]).toContain("no-store");
  expect(res.headers["x-bad"]).toBeUndefined();
});

test("another user can't open, read, retry or delete a document", async () => {
  const { body } = await upload(ana, onePage("private"), "private.pdf");
  const url = `/api/documents/${body.document.id}`;
  const attempts = [
    ben.agent.get(url),
    ben.agent.get(`${url}/file`),
    ben.agent.get(`${url}/pages/1`),
    ben.agent.post(`${url}/retry`),
    ben.agent.delete(url),
  ];
  for (const attempt of attempts) expect((await attempt).status).toBe(404);
  expect((await ana.agent.get(`${url}/file`)).status).toBe(200);
});

test("a visitor who is not signed in can't upload", async () => {
  const visitor = await signUp(app, "visitor");
  await visitor.agent.post("/api/auth/sign-out").send({});
  expect((await upload(visitor, onePage("nobody"), "x.pdf")).status).toBe(401);
});
