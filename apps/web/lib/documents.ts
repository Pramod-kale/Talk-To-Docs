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

export type Block =
  | { type: "heading"; text: string }
  | { type: "paragraph"; text: string }
  | { type: "table"; rows: string[][] };

export interface PageContents {
  page: { number: number; source: "text" | "image"; blocks: Block[]; warning: string | null };
  pagesWithWarnings: number[];
}

export const isWaiting = (doc: DocumentSummary) => doc.status === "queued" || doc.status === "reading";

/** Word and text files have no pages of their own, so the app cuts them into parts. */
export const pageWord = (doc: DocumentSummary) => (doc.kind === "pdf" ? "page" : "part");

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
