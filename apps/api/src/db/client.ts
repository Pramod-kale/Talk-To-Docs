import { sql } from "drizzle-orm";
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

/** Connection for accounts and sessions only. */
export const createAuthDatabase = connect;

/**
 * Access to user data. The connection itself is never exposed: the only way in
 * is asUser, which tells Postgres whose rows this transaction may touch.
 */
export function createUserDatabase(url: string) {
  const db = connect(url);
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
    async ping() {
      await db.execute(sql`select 1`);
    },
    close: () => db.$client.end(),
  };
}

export type UserDatabase = ReturnType<typeof createUserDatabase>;
