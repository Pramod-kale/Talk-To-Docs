import type { DocumentSummary } from "./documents";

export interface ConversationSummary {
  id: string;
  title: string;
  updatedAt: string;
}

export interface Citation {
  id: string;
  /** Which sentence of the answer it supports. Empty for a closest section. */
  statement: number | null;
  page: number;
  section: string | null;
  quote: string;
  documentId: string;
  documentName: string;
  kind: DocumentSummary["kind"];
  version: number;
  isCurrent: boolean;
}

/** Which part of a question is bold or italic. */
export interface Mark {
  start: number;
  end: number;
  style: "bold" | "italic";
}

export interface Question {
  id: string;
  text: string;
  marks: Mark[] | null;
  /** The part of an earlier answer that this question replies to. */
  replyTo: string | null;
  searchedFor: string | null;
  status:
    | "queued"
    | "searching"
    | "writing"
    | "reviewing"
    | "rechecking"
    | "answered"
    | "not_found"
    | "disagreed"
    | "failed"
    | "removed";
  statements: string[] | null;
  error: string | null;
  citations: Citation[];
}

export const progressText: Partial<Record<Question["status"], string>> = {
  queued: "Waiting for its turn",
  searching: "Searching your documents",
  writing: "The first model is writing an answer",
  reviewing: "The second model is checking it against the sources",
  rechecking: "The second model found a problem, so the first is checking again",
};

export const isWorking = (question: Question) => question.status in progressText;

export const placeOf = (c: Citation) => `${c.documentName}, ${c.kind === "pdf" ? "page" : "part"} ${c.page}`;

export const isOutdated = (question: Question) => question.citations.some((c) => !c.isCurrent);

/** Says which documents the answers can't use yet. */
export function missingFrom(documents: DocumentSummary[]) {
  const names = documents.filter((d) => d.status !== "ready").map((d) => `“${d.name}”`);
  if (names.length === 0) return undefined;
  const shown = names.length > 3 ? [...names.slice(0, 2), `${names.length - 2} more`] : names;
  return `${new Intl.ListFormat("en").format(shown)} ${names.length === 1 ? "is" : "are"} not ready, so answers don't use ${names.length === 1 ? "it" : "them"} yet.`;
}

export const MAX_QUESTION = 1000;
