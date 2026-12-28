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

export interface Question {
  id: string;
  text: string;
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
