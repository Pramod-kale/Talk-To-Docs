import request from "supertest";
import { inject } from "vitest";
import type { Embed } from "../src/answering/search.js";
import { createApp } from "../src/app.js";
import { createAuth } from "../src/auth.js";
import { createAuthDatabase, createUserDatabase, type UserDatabase } from "../src/db/client.js";
import { documents, documentVersions } from "../src/db/schema.js";

export const APP_URL = "http://localhost:3000";
export const PASSWORD = "correct horse battery";

export function startApp() {
  const urls = inject("urls");
  const authDb = createAuthDatabase(urls.auth);
  const db = createUserDatabase(urls.user);
  const auth = createAuth(authDb, { APP_URL, BETTER_AUTH_SECRET: "test-secret-that-is-long-enough-123" });
  return {
    app: createApp({ auth, db, models: { writer: "writer", reviewer: "reviewer", reader: "reader" } }),
    db,
    close: () => Promise.all([db.close(), authDb.$client.end()]),
  };
}

let nextClient = 1;

/** Each client gets its own address, so the sign-in limit counts them separately. */
export function client(app: ReturnType<typeof createApp>) {
  const address = `10.0.0.${nextClient++}`;
  return request.agent(app).set("Origin", APP_URL).set("X-Forwarded-For", address);
}

export type Client = ReturnType<typeof client>;

export async function signUp(app: ReturnType<typeof createApp>, name: string) {
  const agent = client(app);
  const email = `${name}-${crypto.randomUUID()}@example.com`;
  const res = await agent.post("/api/auth/sign-up/email").send({ name, email, password: PASSWORD });
  if (res.status !== 200) throw new Error(`Sign-up failed: ${res.status} ${res.text}`);
  return { agent, email, id: res.body.user.id as string };
}

export const someFile = () => ({
  fileName: "file.pdf",
  kind: "pdf" as const,
  size: 1,
  sha256: crypto.randomUUID(),
});

export function addDocument(db: UserDatabase, userId: string, name: string) {
  return db.asUser(userId, async (tx) => {
    const [doc] = await tx.insert(documents).values({ userId, name }).returning();
    await tx
      .insert(documentVersions)
      .values({ documentId: doc!.id, userId, number: 1, ...someFile() });
    return doc!;
  });
}

/**
 * Stands in for the search model. Texts that share words get similar vectors,
 * which is enough to test everything around the model.
 */
export const fakeEmbed: Embed = async (texts) =>
  texts.map((text) => {
    const vector = Array<number>(1024).fill(0);
    for (const word of text.toLowerCase().match(/[a-z]{3,}/g) ?? ["none"]) {
      let hash = 7;
      for (const letter of word) hash = (hash * 31 + letter.charCodeAt(0)) % 1024;
      vector[hash]! += 1;
    }
    return vector;
  });
