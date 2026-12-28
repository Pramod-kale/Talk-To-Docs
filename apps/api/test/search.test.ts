import { afterAll, beforeAll, expect, test } from "vitest";
import { searchPassages } from "../src/answering/search.js";
import { documents, documentVersions, passages } from "../src/db/schema.js";
import { fakeEmbed, signUp, someFile, startApp } from "./helpers.js";

const { app, db, close } = startApp();
afterAll(close);

let ana: string;
let ben: string;

async function add(userId: string, name: string, texts: string[], version: Partial<typeof documentVersions.$inferInsert> = {}) {
  const vectors = await fakeEmbed(texts);
  return db.asUser(userId, async (tx) => {
    const [doc] = await tx.insert(documents).values({ userId, name }).returning();
    const [v] = await tx
      .insert(documentVersions)
      .values({ documentId: doc!.id, userId, number: 1, status: "ready", ...someFile(), ...version })
      .returning();
    await tx.insert(passages).values(
      texts.map((text, i) => ({
        versionId: v!.id, userId, position: i + 1, firstPage: i + 1, lastPage: i + 1,
        pieces: [{ page: i + 1, text }], text, embedding: vectors[i]!,
      })),
    );
    return doc!.id;
  });
}

const search = (userId: string, question: string, options = {}) => searchPassages(db, fakeEmbed, userId, question, options);
const names = async (...args: Parameters<typeof search>) => [...new Set((await search(...args)).map((p) => p.documentName))];

beforeAll(async () => {
  ana = (await signUp(app, "ana")).id;
  ben = (await signUp(app, "ben")).id;
  await add(ana, "Lease", ["The notice period for the lease is ninety days.", "Rent is due on the first. Reference ZX-4471."]);
  await add(ana, "Lease, replaced", ["The notice period for the lease is thirty days."], { isCurrent: false });
  await add(ana, "Lease, half read", ["The notice period for the lease is ten days."], { status: "reading" });
  await add(ben, "Ben's lease", ["The notice period for the lease is sixty days."]);
});

test("finds by meaning and by exact code, best first", async () => {
  expect((await search(ana, "What is the notice period?"))[0]).toMatchObject({ documentName: "Lease", firstPage: 1 });
  expect((await search(ana, "What does ZX-4471 refer to?"))[0]).toMatchObject({ firstPage: 2 });
});

test("never searches replaced versions, unfinished files or other people's documents", async () => {
  expect(await names(ana, "notice period lease")).toEqual(["Lease"]);
  expect(await names(ben, "notice period lease")).toEqual(["Ben's lease"]);
});

test("can be limited to chosen documents, but not to reach someone else's", async () => {
  const other = await add(ana, "Policy", ["Notice of absence goes to your manager."]);
  expect(await names(ana, "notice", { documentIds: [other] })).toEqual(["Policy"]);
  expect(await names(ben, "notice", { documentIds: [other] })).toEqual([]);
});

test("copes with questions that have no words to look for", async () => {
  expect((await search(ana, "???")).length).toBeGreaterThan(0);
  expect((await search(ana, "it's 'quoted' | & ! :*")).length).toBeGreaterThan(0);
});
