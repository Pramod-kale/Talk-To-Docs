import { and, asc, count, desc, eq, inArray } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import type { UserDatabase, UserTransaction } from "../db/client.js";
import { citations, conversations, documents, documentVersions, questions } from "../db/schema.js";
import { NotFoundError, UserError } from "../errors.js";
import { idFrom } from "./ids.js";

const MAX_QUESTION = 1000;
/** Questions one person can have waiting, because everyone shares the same models. */
const MAX_WAITING = 3;

const waiting = ["queued", "searching", "writing", "reviewing", "rechecking"] as const;

function questionFrom(body: unknown) {
  const text = z.object({ question: z.string().trim() }).safeParse(body).data?.question.toWellFormed().replaceAll("\0", "");
  if (!text) throw new UserError(400, "Write a question first.");
  if (text.length > MAX_QUESTION) throw new UserError(400, `Keep the question under ${MAX_QUESTION} characters.`);
  return text;
}

async function checkCanAsk(tx: UserTransaction) {
  const [ready] = await tx
    .select({ id: documentVersions.id })
    .from(documentVersions)
    .where(and(eq(documentVersions.status, "ready"), eq(documentVersions.isCurrent, true)))
    .limit(1);
  if (!ready) throw new UserError(409, "Upload a document first, and wait until it is ready.");
  const [open] = await tx.select({ questions: count() }).from(questions).where(inArray(questions.status, [...waiting]));
  if (open!.questions >= MAX_WAITING) throw new UserError(429, "Wait until your earlier questions are answered.");
}

// Queries here don't filter by owner: the database does it for every table.
export function conversationRoutes(db: UserDatabase) {
  const router = Router();

  router.get("/", async (_req, res) => {
    const rows = await db.asUser(res.locals.userId, (tx) =>
      tx
        .select({ id: conversations.id, title: conversations.title, updatedAt: conversations.updatedAt })
        .from(conversations)
        .orderBy(desc(conversations.updatedAt))
        .limit(200),
    );
    res.json({ conversations: rows });
  });

  /** Starts a conversation with its first question. */
  router.post("/", async (req, res) => {
    const text = questionFrom(req.body);
    const userId = res.locals.userId;
    const conversation = await db.asUser(userId, async (tx) => {
      await checkCanAsk(tx);
      const [created] = await tx.insert(conversations).values({ userId, title: text }).returning({ id: conversations.id });
      await tx.insert(questions).values({ conversationId: created!.id, userId, text });
      return created!;
    });
    res.status(201).json({ conversation });
  });

  router.get("/:id", async (req, res) => {
    const id = idFrom(req.params.id);
    const result = await db.asUser(res.locals.userId, async (tx) => {
      const [conversation] = await tx
        .select({ id: conversations.id, title: conversations.title })
        .from(conversations)
        .where(eq(conversations.id, id));
      if (!conversation) throw new NotFoundError();
      const asked = await tx
        .select({
          id: questions.id,
          text: questions.text,
          searchedFor: questions.searchedFor,
          status: questions.status,
          statements: questions.statements,
          error: questions.error,
        })
        .from(questions)
        .where(eq(questions.conversationId, id))
        .orderBy(asc(questions.createdAt));
      const cited = await tx
        .select({
          id: citations.id,
          questionId: citations.questionId,
          statement: citations.statement,
          page: citations.page,
          section: citations.section,
          quote: citations.quote,
          documentId: documents.id,
          documentName: documents.name,
          kind: documentVersions.kind,
          version: documentVersions.number,
          isCurrent: documentVersions.isCurrent,
        })
        .from(citations)
        .innerJoin(questions, eq(questions.id, citations.questionId))
        .innerJoin(documentVersions, eq(documentVersions.id, citations.versionId))
        .innerJoin(documents, eq(documents.id, documentVersions.documentId))
        .where(eq(questions.conversationId, id))
        .orderBy(asc(citations.position));
      return {
        conversation,
        questions: asked.map((q) => ({
          ...q,
          citations: cited.filter((c) => c.questionId === q.id).map(({ questionId, ...c }) => c),
        })),
      };
    });
    res.json(result);
  });

  router.post("/:id/questions", async (req, res) => {
    const id = idFrom(req.params.id);
    const text = questionFrom(req.body);
    const userId = res.locals.userId;
    const question = await db.asUser(userId, async (tx) => {
      const [conversation] = await tx
        .update(conversations)
        .set({ updatedAt: new Date() })
        .where(eq(conversations.id, id))
        .returning({ id: conversations.id });
      if (!conversation) throw new NotFoundError();
      await checkCanAsk(tx);
      const [created] = await tx
        .insert(questions)
        .values({ conversationId: id, userId, text })
        .returning({ id: questions.id });
      return created!;
    });
    res.status(201).json({ question });
  });

  /** Asks a question again if something went wrong, or if its answer was removed. */
  router.post("/:id/questions/:questionId/retry", async (req, res) => {
    const [id, questionId] = [idFrom(req.params.id), idFrom(req.params.questionId)];
    await db.asUser(res.locals.userId, async (tx) => {
      const retried = await tx
        .update(questions)
        .set({ status: "queued", attempts: 0, error: null, leaseUntil: null })
        .where(
          and(
            eq(questions.id, questionId),
            eq(questions.conversationId, id),
            inArray(questions.status, ["failed", "removed"]),
          ),
        )
        .returning({ id: questions.id });
      if (retried.length === 0) throw new NotFoundError();
    });
    res.status(202).json({ ok: true });
  });

  router.delete("/:id", async (req, res) => {
    const id = idFrom(req.params.id);
    const deleted = await db.asUser(res.locals.userId, (tx) =>
      tx.delete(conversations).where(eq(conversations.id, id)).returning({ id: conversations.id }),
    );
    if (deleted.length === 0) throw new NotFoundError();
    res.status(204).end();
  });

  return router;
}
