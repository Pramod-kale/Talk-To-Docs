import { and, desc, eq, inArray, isNotNull, lt } from "drizzle-orm";
import { answerQuestion, type Models, type Outcome } from "../answering/answer.js";
import { completeQuestion } from "../answering/follow-up.js";
import { isPartOfAnswer, notOutdated } from "../answering/reply.js";
import { type Embed, searchPassages } from "../answering/search.js";
import type { Claim, UserDatabase } from "../db/client.js";
import { citations, conversations, documentVersions, questions } from "../db/schema.js";
import { ModelUnavailableError } from "../models/ollama.js";
import { pieceText } from "../reading/passages.js";
import { describeError, keepLease, LostClaimError } from "./lease.js";

const MAX_ATTEMPTS = 2;
/** How many earlier questions a follow-up can refer to. */
const EARLIER = 3;

export async function answerClaimed(db: UserDatabase, models: Models & { embed: Embed }, claim: Claim): Promise<void> {
  const stopRenewing = keepLease((leaseUntil) => update(db, claim, { leaseUntil }));
  try {
    const { question, replyTo, earlier } = await load(db, claim);
    const full = await completeQuestion(models, earlier, question, replyTo);
    if (full !== question) {
      // The rewritten question can hold words from earlier answers. If one of
      // those was cleared in the meantime, this fails and is tried again.
      await db.asUser(claim.userId, async (tx) => {
        const kept = await tx
          .select({ id: questions.id })
          .from(questions)
          .where(and(inArray(questions.id, earlier.map((e) => e.id)), eq(questions.status, "answered")))
          .for("share");
        if (kept.length < earlier.length) throw new Error("An earlier answer was removed while it was being used");
        const saved = await tx
          .update(questions)
          .set({ searchedFor: full })
          .where(and(stillOurs(claim), replyTo ? eq(questions.replyTo, replyTo) : undefined))
          .returning({ id: questions.id });
        if (replyTo && saved.length === 0) throw new Error("The part of the answer was removed while it was being used");
      });
    }
    const passages = await searchPassages(db, models.embed, claim.userId, full);
    const outcome = await answerQuestion(models, full, passages, (status) => {
      // Only for showing progress, so the answer doesn't wait for it.
      update(db, claim, { status }).catch(() => {});
    });
    await save(db, claim, outcome);
  } catch (error) {
    if (error instanceof LostClaimError) return;
    const unavailable = error instanceof ModelUnavailableError;
    const final = unavailable || claim.attempt >= MAX_ATTEMPTS;
    if (!unavailable) console.error(`Answering ${claim.id} failed on attempt ${claim.attempt}:`, describeError(error));
    await update(db, claim, {
      status: final ? "failed" : "queued",
      leaseUntil: null,
      error: !final
        ? null
        : unavailable
          ? "The local models are not running. Start Ollama, then try again."
          : "Something went wrong while answering. Please try again.",
    }).catch((e) => {
      if (!(e instanceof LostClaimError)) throw e;
    });
  } finally {
    stopRenewing();
  }
}

const stillOurs = (claim: Claim) =>
  and(
    eq(questions.id, claim.id),
    eq(questions.attempts, claim.attempt),
    inArray(questions.status, ["searching", "writing", "reviewing", "rechecking"]),
  );

async function update(db: UserDatabase, claim: Claim, values: Partial<typeof questions.$inferInsert>) {
  await db.asUser(claim.userId, async (tx) => {
    const changed = await tx.update(questions).set(values).where(stillOurs(claim)).returning({ id: questions.id });
    if (changed.length === 0) throw new LostClaimError();
  });
}

function load(db: UserDatabase, claim: Claim) {
  return db.asUser(claim.userId, async (tx) => {
    const [row] = await tx.select().from(questions).where(stillOurs(claim));
    if (!row) throw new LostClaimError();
    const earlier = await tx
      .select({ id: questions.id, question: questions.text, statements: questions.statements })
      .from(questions)
      .where(
        and(
          eq(questions.conversationId, row.conversationId),
          lt(questions.createdAt, row.createdAt),
          eq(questions.status, "answered"),
          isNotNull(questions.statements),
          // An answer from a replaced version would bring old facts back in.
          notOutdated(tx),
        ),
      )
      .orderBy(desc(questions.createdAt))
      .limit(EARLIER);
    // The same goes for a part of one, if the document was replaced after the user picked it.
    const usable = row.replyTo && (await isPartOfAnswer(tx, row.conversationId, row.replyTo));
    return {
      question: row.text,
      replyTo: usable ? row.replyTo! : undefined,
      earlier: earlier.reverse().map((e) => ({ id: e.id, question: e.question, answer: e.statements!.join(" ") })),
    };
  });
}

async function save(db: UserDatabase, claim: Claim, outcome: Outcome) {
  const rows: Omit<typeof citations.$inferInsert, "questionId" | "userId" | "position">[] =
    outcome.kind === "answer"
      ? outcome.statements.flatMap(({ sources }, statement) =>
          sources.map((e) => ({
            statement,
            versionId: e.passage.versionId,
            page: e.page,
            section: e.passage.section,
            quote: [e.title, e.text].filter(Boolean).join("\n"),
          })),
        )
      : outcome.closest.map((p) => ({
          versionId: p.versionId,
          page: p.firstPage,
          section: p.section,
          quote: shorten(p.pieces.map(pieceText).join("\n")),
        }));

  await db.asUser(claim.userId, async (tx) => {
    const used = [...new Set(rows.map((r) => r.versionId))];
    if (used.length) {
      // Locked until the answer is saved, so a document deleted or replaced in
      // the meantime can't leave an answer behind.
      const current = await tx
        .select({ id: documentVersions.id })
        .from(documentVersions)
        .where(and(inArray(documentVersions.id, used), eq(documentVersions.isCurrent, true)))
        .for("share");
      if (current.length < used.length) throw new Error("A document changed while the question was being answered");
    }
    const changed = await tx
      .update(questions)
      .set({
        status: outcome.kind === "answer" ? "answered" : outcome.reason === "disagreed" ? "disagreed" : "not_found",
        statements: outcome.kind === "answer" ? outcome.statements.map((s) => s.text) : null,
        leaseUntil: null,
        error: null,
      })
      .where(stillOurs(claim))
      .returning({ conversationId: questions.conversationId });
    if (changed.length === 0) throw new LostClaimError();
    if (rows.length) {
      await tx
        .insert(citations)
        .values(rows.map((r, position) => ({ ...r, position, questionId: claim.id, userId: claim.userId })));
    }
    await tx.update(conversations).set({ updatedAt: new Date() }).where(eq(conversations.id, changed[0]!.conversationId));
  });
}

const shorten = (text: string, length = 400) =>
  text.length <= length ? text : `${text.slice(0, text.lastIndexOf(" ", length))} …`;
