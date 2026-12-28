import { eq } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, test } from "vitest";
import { documents, documentVersions } from "../src/db/schema.js";
import { addDocument, signUp, startApp } from "./helpers.js";

const { app, db, close } = startApp();
const urls = inject("urls");
const admin = new pg.Pool({ connectionString: urls.admin });
const asAppUser = new pg.Pool({ connectionString: urls.user });
const asAppAuth = new pg.Pool({ connectionString: urls.auth });
afterAll(() => Promise.all([close(), admin.end(), asAppUser.end(), asAppAuth.end()]));

let ana: Awaited<ReturnType<typeof signUp>>;
let ben: Awaited<ReturnType<typeof signUp>>;
let anasDocument: { id: string };

beforeAll(async () => {
  ana = await signUp(app, "ana");
  ben = await signUp(app, "ben");
  anasDocument = await addDocument(db, ana.id, "Ana's contract");
  await addDocument(db, ben.id, "Ben's policy");
});

describe("through the API", () => {
  test("each user lists only their own documents", async () => {
    const names = async (user: typeof ana) =>
      (await user.agent.get("/api/documents")).body.documents.map((d: { name: string }) => d.name);
    expect(await names(ana)).toEqual(["Ana's contract"]);
    expect(await names(ben)).toEqual(["Ben's policy"]);
  });

  test("another user's document looks the same as one that does not exist", async () => {
    expect((await ana.agent.get(`/api/documents/${anasDocument.id}`)).status).toBe(200);
    const theirs = await ben.agent.get(`/api/documents/${anasDocument.id}`);
    const missing = await ben.agent.get(`/api/documents/${crypto.randomUUID()}`);
    expect(theirs.status).toBe(404);
    expect([theirs.status, theirs.body]).toEqual([missing.status, missing.body]);
  });
});

describe("in the database, with no owner filter in the query", () => {
  test("reading returns only the current user's rows", async () => {
    const rows = await db.asUser(ben.id, (tx) => tx.select().from(documents));
    expect(rows.map((r) => r.userId)).toEqual([ben.id]);
  });

  test("changing or deleting another user's rows does nothing", async () => {
    const changed = await db.asUser(ben.id, (tx) =>
      tx.update(documents).set({ name: "Taken" }).where(eq(documents.id, anasDocument.id)).returning(),
    );
    const deleted = await db.asUser(ben.id, (tx) =>
      tx.delete(documents).where(eq(documents.id, anasDocument.id)).returning(),
    );
    expect([changed, deleted]).toEqual([[], []]);
    const { rows } = await admin.query("select name from documents where id = $1", [anasDocument.id]);
    expect(rows).toEqual([{ name: "Ana's contract" }]);
  });

  test("adding a row in another user's name is refused", async () => {
    const attempt = db.asUser(ben.id, (tx) => tx.insert(documents).values({ userId: ana.id, name: "Planted" }));
    await expect(attempt).rejects.toMatchObject({ cause: { code: "42501" } });
  });

  test("a version can't be attached to another user's document", async () => {
    const attempt = db.asUser(ben.id, (tx) =>
      tx.insert(documentVersions).values({
        documentId: anasDocument.id,
        userId: ben.id,
        number: 2,
        isCurrent: false,
        fileName: "planted.pdf",
      }),
    );
    await expect(attempt).rejects.toMatchObject({ cause: { code: "23503" } });
  });

  test("a connection that names no user sees nothing, even after serving one", async () => {
    const connection = await asAppUser.connect();
    try {
      expect((await connection.query("select * from documents")).rows).toEqual([]);
      await connection.query("begin");
      await connection.query("select set_config('app.user_id', $1, true)", [ana.id]);
      expect((await connection.query("select * from documents")).rows).toHaveLength(1);
      await connection.query("commit");
      expect((await connection.query("select * from documents")).rows).toEqual([]);
    } finally {
      connection.release();
    }
  });

  test("the two roles can't reach each other's tables", async () => {
    await expect(asAppUser.query('select * from auth."user"')).rejects.toMatchObject({ code: "42501" });
    await expect(asAppAuth.query("select * from public.documents")).rejects.toMatchObject({ code: "42501" });
  });

  // Guards tables that later stages add.
  test("every table with user data has the ownership rule", async () => {
    const { rows } = await admin.query(`
      select c.relname as name, c.relrowsecurity as protected,
             array(select p.polname::text from pg_policy p where p.polrelid = c.oid) as policies
      from pg_class c where c.relkind in ('r', 'p') and c.relnamespace = 'public'::regnamespace`);
    expect(rows.length).toBeGreaterThan(0);
    for (const table of rows) {
      expect(table, table.name).toMatchObject({ protected: true, policies: ["owner_only"] });
    }
  });
});
