import type { FileKind } from "../db/schema.js";
import { type ReadPage, splitIntoParts } from "./blocks.js";
import { docxBlocks } from "./docx.js";
import { UnreadableError } from "./errors.js";
import { openPdf, readPdfPage } from "./pdf.js";
import { textBlocks } from "./text.js";

/*
 * Runs in its own process, because uploaded files are written by strangers. It
 * gets no passwords or settings, and the worker stops it if it hangs or uses
 * too much memory. The worker asks for one page at a time.
 */

export type ReaderRequest = { kind: FileKind; data: Uint8Array } | { page: number };
export type ReaderReply =
  | { pageCount: number }
  | { page: ReadPage; picture?: Uint8Array }
  | { unreadable: string }
  | { crashed: string };

type Read = (number: number) => Promise<{ page: ReadPage; picture?: Uint8Array }>;
let read: Read | undefined;

async function open(kind: FileKind, data: Uint8Array): Promise<number> {
  if (kind === "pdf") {
    const pdf = await openPdf(new Uint8Array(data));
    read = async (number) => {
      const page = await pdf.getPage(number);
      const result = await readPdfPage(page);
      page.cleanup();
      return result;
    };
    return pdf.numPages;
  }
  const blocks =
    kind === "docx" ? await docxBlocks(Buffer.from(data)) : textBlocks(new TextDecoder().decode(data));
  const parts = splitIntoParts(blocks);
  read = async (number) => ({ page: { number, source: "text", blocks: parts[number - 1]! } });
  return parts.length;
}

process.on("message", async (request: ReaderRequest) => {
  let reply: ReaderReply;
  try {
    if ("kind" in request) reply = { pageCount: await open(request.kind, request.data) };
    else reply = await read!(request.page);
  } catch (error) {
    reply =
      error instanceof UnreadableError ? { unreadable: error.message } : { crashed: (error as Error)?.name ?? "Error" };
  }
  process.send!(reply);
});
