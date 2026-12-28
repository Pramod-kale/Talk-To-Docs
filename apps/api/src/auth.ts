import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import type { Config } from "./config.js";
import type { Database } from "./db/client.js";
import * as schema from "./db/schema.js";
import { createSignInLimit } from "./sign-in-limit.js";

const minutes = (n: number) => n * 60;

export function createAuth(db: Database, config: Pick<Config, "APP_URL" | "BETTER_AUTH_SECRET">) {
  const signInLimit = createSignInLimit(db);

  return betterAuth({
    baseURL: config.APP_URL,
    secret: config.BETTER_AUTH_SECRET,
    trustedOrigins: [config.APP_URL],
    database: drizzleAdapter(db, { provider: "pg", schema }),
    emailAndPassword: { enabled: true, minPasswordLength: 10 },
    // Documents and everything taken from them go with the account: each user
    // table references auth.user with "on delete cascade".
    user: { deleteUser: { enabled: true } },
    // These limits are per network address. Visitors whose address is unknown
    // share one count, so they are loose; createSignInLimit stops guessing.
    rateLimit: {
      enabled: true,
      storage: "database",
      customRules: {
        // Read on every page load, by the web server on everyone's behalf.
        "/get-session": false,
        "/sign-in/email": { window: minutes(15), max: 100 },
        "/sign-up/email": { window: minutes(60), max: 50 },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/sign-in/email" || typeof ctx.body?.email !== "string") return;
        if (!(await signInLimit.attempt(ctx.body.email))) {
          throw new APIError("TOO_MANY_REQUESTS", { message: "Too many sign-in attempts." });
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/sign-in/email" && ctx.context.newSession) {
          await signInLimit.clear(ctx.context.newSession.user.email);
        }
      }),
    },
    telemetry: { enabled: false },
  });
}

export type Auth = ReturnType<typeof createAuth>;
