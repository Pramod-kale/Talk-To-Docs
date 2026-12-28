import { createHash } from "node:crypto";
import { and, count, eq } from "drizzle-orm";
import type { RequestHandler } from "express";
import multer, { MulterError } from "multer";
import type { UserDatabase } from "../db/client.js";
import { documents, documentVersions, type FileKind, versionFiles } from "../db/schema.js";
import { UserError } from "../errors.js";

const MB = 1024 * 1024;
export const MAX_FILE_SIZE = 25 * MB;
export const MAX_DOCUMENTS = 50;

const parse = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE, files: 1, fields: 0, parts: 1 },
  defParamCharset: "utf8",
}).single("file");

/** Takes one file from the request, with messages the user can act on. */
export const receiveFile: RequestHandler = (req, res, next) => {
  parse(req, res, (error: unknown) => {
    if (error instanceof MulterError) {
      const tooLarge = error.code === "LIMIT_FILE_SIZE";
      return next(
        tooLarge
          ? new UserError(413, `This file is larger than ${MAX_FILE_SIZE / MB} MB.`)
          : new UserError(400, "Send one file at a time."),
      );
    }
    if (error) return next(new UserError(400, "The upload was interrupted. Please try again."));
    if (!req.file) return next(new UserError(400, "Choose a file to upload."));
    next();
  });
};

/** Decides what a file is from its contents. The name and the type sent with it can be wrong. */
export function detectKind(data: Buffer, fileName: string): FileKind {
  if (data.length === 0) throw new UserError(400, "This file is empty.");
  if (data.subarray(0, 1024).includes("%PDF-")) return "pdf";
  if (data.subarray(0, 4).equals(Buffer.from("PK\x03\x04")) && data.includes("word/document.xml")) return "docx";
  if (data.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0]))) {
    throw new UserError(415, "Old Word files (.doc) can't be read. Save it as .docx or PDF and upload that.");
  }
  if (/\.(txt|md|markdown)$/i.test(fileName) && isText(data)) return "text";
  throw new UserError(415, "This type of file can't be read. Upload a PDF, Word (.docx), text or Markdown file.");
}

function isText(data: Buffer) {
  try {
    return !new TextDecoder("utf-8", { fatal: true }).decode(data).includes("\0");
  } catch {
    return false;
  }
}

const cleanName = (name: string) =>
  name.toWellFormed().replace(/[\p{Cc}\p{Cf}/\\]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 200) || "Untitled";

export async function saveUpload(db: UserDatabase, userId: string, file: { originalname: string; buffer: Buffer }) {
  const fileName = cleanName(file.originalname);
  const kind = detectKind(file.buffer, fileName);
  const sha256 = createHash("sha256").update(file.buffer).digest("hex");

  const sameFile = () =>
    db.asUser(userId, async (tx) => {
      const [existing] = await tx
        .select({ id: documents.id, name: documents.name })
        .from(documentVersions)
        .innerJoin(documents, eq(documents.id, documentVersions.documentId))
        .where(and(eq(documentVersions.sha256, sha256), eq(documentVersions.isCurrent, true)));
      return existing;
    });
  const alreadyThere = (existing: { id: string; name: string }) =>
    new UserError(409, `This file is already in your library as "${existing.name}".`, { documentId: existing.id });

  const existing = await sameFile();
  if (existing) throw alreadyThere(existing);
  try {
    return await db.asUser(userId, async (tx) => {
      const [total] = await tx.select({ documents: count() }).from(documents);
      if (total!.documents >= MAX_DOCUMENTS) {
        throw new UserError(409, `Your library is full (${MAX_DOCUMENTS} documents). Delete one to make room.`);
      }
      const [document] = await tx
        .insert(documents)
        .values({ userId, name: fileName.replace(/\.(pdf|docx|txt|md|markdown)$/i, "") || fileName })
        .returning({ id: documents.id });
      const [version] = await tx
        .insert(documentVersions)
        .values({ documentId: document!.id, userId, number: 1, fileName, kind, size: file.buffer.length, sha256 })
        .returning({ id: documentVersions.id });
      await tx.insert(versionFiles).values({ versionId: version!.id, userId, data: file.buffer });
      return document!;
    });
  } catch (error) {
    // The same file was uploaded twice at the same moment.
    const isDuplicate = (error as { cause?: { constraint?: string } }).cause?.constraint === "document_versions_same_file_idx";
    const winner = isDuplicate ? await sameFile() : undefined;
    throw winner ? alreadyThere(winner) : error;
  }
}
