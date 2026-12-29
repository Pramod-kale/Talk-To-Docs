import { fromNodeHeaders, toNodeHandler } from "better-auth/node";
import express, { type ErrorRequestHandler, type RequestHandler } from "express";
import type { Auth } from "./auth.js";
import type { UserDatabase } from "./db/client.js";
import { NotFoundError, UserError } from "./errors.js";
import { conversationRoutes } from "./routes/conversations.js";
import { documentRoutes } from "./routes/documents.js";

declare global {
  namespace Express {
    interface Locals {
      userId: string;
    }
  }
}

interface Parts {
  auth: Auth;
  db: UserDatabase;
  /** The names of the models, for the settings page. */
  models: { writer: string; reviewer: string; reader: string };
}

export function createApp({ auth, db, models }: Parts) {
  const app = express();
  app.disable("x-powered-by");

  app.get("/api/health", async (_req, res) => {
    await db.ping();
    res.json({ ok: true });
  });

  // Better Auth reads the raw body, so it must come before express.json().
  app.all("/api/auth/*splat", toNodeHandler(auth));

  const requireUser: RequestHandler = async (req, res, next) => {
    const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
    if (!session) {
      res.status(401).json({ error: "Please sign in." });
      return;
    }
    res.locals.userId = session.user.id;
    res.set("Cache-Control", "private, no-store");
    next();
  };

  // Everything below this line needs a signed-in user.
  app.use("/api", requireUser, express.json());
  app.use("/api/documents", documentRoutes(db));
  app.use("/api/conversations", conversationRoutes(db));

  app.get("/api/models", (_req, res) => {
    res.json(models);
  });

  app.use((_req, _res, next) => next(new NotFoundError()));

  const handleError: ErrorRequestHandler = (error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof NotFoundError) {
      res.status(404).json({ error: "Not found." });
      return;
    }
    if (error instanceof UserError) {
      res.status(error.status).json({ error: error.message, ...error.details });
      return;
    }
    if (typeof error?.status === "number" && error.status >= 400 && error.status < 500) {
      res.status(error.status).json({ error: "The request could not be read." });
      return;
    }
    // Database errors can carry query values, so log only what kind of error it was.
    console.error(`${req.method} ${req.path} failed:`, error?.name, error?.cause?.code ?? error?.code ?? "");
    res.status(500).json({ error: "Something went wrong. Please try again." });
  };
  app.use(handleError);

  return app;
}
