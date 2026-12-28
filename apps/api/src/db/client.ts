import { type SQL, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema.js";

function connect(url: string) {
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  // Without a listener, a dropped idle connection would stop the process.
  pool.on("error", (error) => console.error("Database connection lost:", error.message));
  return drizzle({ client: pool, schema });
}

export type Database = ReturnType<typeof connect>;
export type UserTransaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** Work that a worker has taken on. It holds it for as long as it renews the lease. */
export interface Claim {
  id: string;
  userId: string;
  attempt: number;
}

/** Connection for accounts and sessions only. */
export const createAuthDatabase = connect;

/**
 * Access to user data. The connection itself is never exposed: the only way to
 * the data is asUser, which tells Postgres whose rows this transaction may touch.
 */
export function createUserDatabase(url: string) {
  const db = connect(url);
  async function claim(call: SQL): Promise<Claim | undefined> {
    const { rows } = await db.execute<{ id: string; user_id: string; attempt: number }>(sql`select * from ${call}`);
    const [row] = rows;
    return row && { id: row.id, userId: row.user_id, attempt: row.attempt };
  }
  return {
    asUser<T>(userId: string, work: (tx: UserTransaction) => Promise<T>): Promise<T> {
      if (!userId) throw new Error("asUser needs a user id");
      return db.transaction(async (tx) => {
        // "true" limits the setting to this transaction, so it can't leak to
        // the next request that reuses the connection.
        await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
        return work(tx);
      });
    },
    /** For the worker: takes the next file to read and says whose it is. */
    claimNextVersion: (leaseSeconds: number) => claim(sql`claim_next_version(${leaseSeconds})`),
    /** For the worker: takes the next question to answer and says whose it is. */
    claimNextQuestion: (leaseSeconds: number) => claim(sql`claim_next_question(${leaseSeconds})`),
    async ping() {
      await db.execute(sql`select 1`);
    },
    close: () => db.$client.end(),
  };
}

export type UserDatabase = ReturnType<typeof createUserDatabase>;
