import { and, eq, isNotNull, notExists } from "drizzle-orm";
import type { UserTransaction } from "../db/client.js";
import { citations, documentVersions, questions } from "../db/schema.js";

/** Leaves out answers that quote a version which has been replaced. */
export const notOutdated = (tx: UserTransaction) =>
  notExists(
    tx
      .select({ id: citations.id })
      .from(citations)
      .innerJoin(documentVersions, eq(documentVersions.id, citations.versionId))
      .where(and(eq(citations.questionId, questions.id), eq(documentVersions.isCurrent, false))),
  );

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/**
 * Whether these words are in an answer of this conversation that still stands.
 * The answers are locked, so a document deleted at the same moment clears the
 * reply too (see the migration "reply").
 */
export async function isPartOfAnswer(tx: UserTransaction, conversationId: string, part: string): Promise<boolean> {
  const answers = await tx
    .select({ statements: questions.statements })
    .from(questions)
    .where(
      and(
        eq(questions.conversationId, conversationId),
        eq(questions.status, "answered"),
        isNotNull(questions.statements),
        notOutdated(tx),
      ),
    )
    .for("share");
  return answers.some((a) => oneLine(a.statements!.join(" ")).includes(oneLine(part)));
}
