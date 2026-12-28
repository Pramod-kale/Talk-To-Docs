import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { Database } from "./db/client.js";
import { rateLimit } from "./db/schema.js";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;

// Hashed, so the table is not a list of the addresses people tried.
const keyFor = (email: string) =>
  `sign-in|${createHash("sha256").update(email.trim().toLowerCase()).digest("hex")}`;

/**
 * Counts sign-in attempts per account. A limit per network address is not
 * enough: an attacker can spread guesses over many addresses, and the address
 * is only known if the hosting provider passes it on.
 */
export function createSignInLimit(db: Database) {
  return {
    /** Records an attempt and says whether it may go ahead. */
    async attempt(email: string): Promise<boolean> {
      const now = Date.now();
      const expired = sql`${rateLimit.lastRequest} < ${now - WINDOW_MS}`;
      const key = keyFor(email);
      // One statement, so parallel guesses can't slip past the count.
      const [row] = await db
        .insert(rateLimit)
        .values({ id: key, key, count: 1, lastRequest: now })
        .onConflictDoUpdate({
          target: rateLimit.key,
          set: {
            count: sql`case when ${expired} then 1 else ${rateLimit.count} + 1 end`,
            // Holds the start of the window, so blocked attempts don't extend it.
            lastRequest: sql`case when ${expired} then ${now} else ${rateLimit.lastRequest} end`,
          },
        })
        .returning({ count: rateLimit.count });
      return row!.count <= MAX_ATTEMPTS;
    },
    async clear(email: string) {
      await db.delete(rateLimit).where(eq(rateLimit.key, keyFor(email)));
    },
  };
}
