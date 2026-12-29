export interface DocumentSummary {
  id: string;
  name: string;
  createdAt: string;
  version: number;
  kind: "pdf" | "docx" | "text";
  status: "queued" | "reading" | "ready" | "failed";
  pageCount: number | null;
  pagesRead: number;
  error: string | null;
  warningCount: number;
}

export interface DocumentVersion {
  id: string;
  number: number;
  fileName: string;
  kind: DocumentSummary["kind"];
  status: DocumentSummary["status"];
  pageCount: number | null;
  isCurrent: boolean;
  createdAt: string;
}

export interface DocumentDetail {
  document: DocumentSummary;
  /** Newest first. */
  versions: DocumentVersion[];
  /** How many answers quote it, and so go away with it. */
  answerCount: number;
}

export type Block =
  { type: "heading"; text: string } | { type: "paragraph"; text: string } | { type: "table"; rows: string[][] };

export interface PageContents {
  page: { number: number; source: "text" | "image"; blocks: Block[]; warning: string | null };
  pagesWithWarnings: number[];
}

export const isWaiting = (doc: DocumentSummary) => doc.status === "queued" || doc.status === "reading";

/** Word and text files have no pages of their own, so the app cuts them into parts. */
export const pageWord = (doc: { kind: DocumentSummary["kind"] }) => (doc.kind === "pdf" ? "page" : "part");

export const countOf = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function statusText(doc: DocumentSummary) {
  switch (doc.status) {
    case "queued":
      return "Waiting to be read";
    case "reading":
      return doc.pageCount ? `Reading ${pageWord(doc)}s (${doc.pagesRead} of ${doc.pageCount})` : "Opening the file";
    case "failed":
      return "Could not be read";
    case "ready":
      return doc.warningCount ? `Ready, except ${countOf(doc.warningCount, pageWord(doc))}` : "Ready";
  }
}

/** The reason the API gave, or a general one if the request never got through. */
export async function errorFrom(res: Response | undefined, fallback: string): Promise<string> {
  const body = await res?.json().catch(() => undefined);
  return typeof body?.error === "string" ? body.error : fallback;
}

export const ACCEPTED_FILES = ".pdf,.docx,.txt,.md,.markdown";
export const MAX_MB = 25;
export const MAX_DOCUMENTS = 50;

export interface UploadProblem {
  message: string;
  /** The document that already has this file. */
  documentId?: string;
  /** The document that this file looks like a new version of. */
  newVersionOf?: string;
}

export async function uploadFile(path: string, file: File): Promise<UploadProblem | undefined> {
  if (file.size > MAX_MB * 1024 * 1024) return { message: `This file is larger than ${MAX_MB} MB.` };
  const body = new FormData();
  body.append("file", file);
  const res = await fetch(path, { method: "POST", body }).catch(() => undefined);
  if (res?.ok) return undefined;
  if (res?.status === 401) return { message: "Your session has ended. Sign in again." };
  const details = res?.status === 409 ? await res.clone().json() : {};
  return { ...details, message: await errorFrom(res, "The upload did not go through. Please try again.") };
}

/** Chats are open while there is at least one document that answers can come from. */
export const canChat = (documents: DocumentSummary[]) => documents.some((d) => d.status === "ready");

export const kindName: Record<DocumentSummary["kind"], string> = { pdf: "PDF", docx: "Word", text: "Text" };

export const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
