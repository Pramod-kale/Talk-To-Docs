import { afterAll, describe, expect, inject, test } from "vitest";
import pg from "pg";
import { addDocument, client, PASSWORD, signUp, startApp } from "./helpers.js";

const { app, db, close } = startApp();
const admin = new pg.Pool({ connectionString: inject("urls").admin });
afterAll(() => Promise.all([close(), admin.end()]));

describe("accounts", () => {
  test("every data route refuses a visitor who is not signed in", async () => {
    for (const path of ["/api/documents", `/api/documents/${crypto.randomUUID()}`, "/api/nothing"]) {
      const res = await client(app).get(path);
      expect(res.status, path).toBe(401);
    }
  });

  test("signing out ends the session on the server", async () => {
    const { agent, email } = await signUp(app, "ana");
    const signIn = await agent.post("/api/auth/sign-in/email").send({ email, password: PASSWORD });
    const cookie = signIn.get("Set-Cookie")!.map((c) => c.split(";")[0]).join("; ");
    const withCopy = () => client(app).get("/api/documents").set("Cookie", cookie);
    expect((await withCopy()).status).toBe(200);
    await agent.post("/api/auth/sign-out").send({}).expect(200);

    // The old cookie must be useless even if someone kept a copy.
    expect((await withCopy()).status).toBe(401);
  });

  test("the password is not stored as typed", async () => {
    const { id } = await signUp(app, "ana");
    const { rows } = await admin.query("select password from auth.account where user_id = $1", [id]);
    expect(rows).toHaveLength(1);
    expect(rows[0].password).not.toContain(PASSWORD);
  });

  test("deleting an account needs the password and removes all its data", async () => {
    const { agent, id } = await signUp(app, "ana");
    const other = await signUp(app, "ben");
    await addDocument(db, id, "Contract");
    await addDocument(db, other.id, "Policy");

    const wrong = await agent.post("/api/auth/delete-user").send({ password: "not the password" });
    expect(wrong.status).toBeGreaterThanOrEqual(400);
    expect(await rowsOwnedBy(id)).toBeGreaterThan(0);

    await agent.post("/api/auth/delete-user").send({ password: PASSWORD }).expect(200);
    expect(await rowsOwnedBy(id)).toBe(0);
    expect((await agent.get("/api/documents")).status).toBe(401);
    expect((await other.agent.get("/api/documents")).body.documents).toHaveLength(1);
  });

  test("guessing a password is blocked, even from many addresses", async () => {
    const { email } = await signUp(app, "ana");
    const other = await signUp(app, "ben");
    const signIn = (email: string, password: string) =>
      client(app).post("/api/auth/sign-in/email").send({ email, password });

    const guesses = await Promise.all(Array.from({ length: 12 }, () => signIn(email, "wrong password")));
    expect(guesses.map((r) => r.status).sort()).toEqual([...Array(10).fill(401), 429, 429]);
    expect((await signIn(email.toUpperCase(), PASSWORD)).status).toBe(429);
    // Nobody else is affected.
    expect((await signIn(other.email, PASSWORD)).status).toBe(200);
  });

  test("signing in successfully resets the count", async () => {
    const { email } = await signUp(app, "ana");
    const signIn = (password: string) =>
      client(app).post("/api/auth/sign-in/email").send({ email, password });
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < 9; i++) expect((await signIn("wrong password")).status).toBe(401);
      expect((await signIn(PASSWORD)).status).toBe(200);
    }
  });
});

/** Counts rows in every table that has a user_id, including tables added later. */
async function rowsOwnedBy(userId: string) {
  const { rows: tables } = await admin.query(
    `select format('%I.%I', table_schema, table_name) as name from information_schema.columns
     where column_name = 'user_id' and table_schema in ('public', 'auth')`,
  );
  let total = 0;
  for (const { name } of tables) {
    const { rows } = await admin.query(`select count(*)::int as n from ${name} where user_id = $1`, [userId]);
    total += rows[0].n;
  }
  return total;
}
