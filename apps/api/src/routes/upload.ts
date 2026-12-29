import { createHash } from "node:crypto";
import { and, eq, max } from "drizzle-orm";
import type { RequestHandler } from "express";
import multer, { MulterError } from "multer";
import type { UserDatabase, UserTransaction } from "../db/client.js";
import { documents, documentVersions, type FileKind, versionFiles } from "../db/schema.js";
import { NotFoundError, UserError } from "../errors.js";

const MB = 1024 * 1024;
export const MAX_FILE_SIZE = 25 * MB;
export const MAX_DOCUMENTS = 50;
const MAX_VERSIONS = 50;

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

interface Upload {
  originalname: string;
  buffer: Buffer;
}

function describeUpload({ originalname, buffer }: Upload) {
  const fileName = cleanName(originalname);
  const kind = detectKind(buffer, fileName);
  return { fileName, kind, size: buffer.length, sha256: createHash("sha256").update(buffer).digest("hex") };
}

const nameOf = (fileName: string) => fileName.replace(/\.(pdf|docx|txt|md|markdown)$/i, "") || fileName;

/** "Contract_v2 (1)" and "contract FINAL" are both "contract". Years stay, as the 2025 report is not the 2024 one. */
export const withoutVersionMarks = (name: string) =>
  name
    .toLowerCase()
    .replace(/[\s_.-]+/g, " ")
    .replace(/\(\d+\)|\b(v|ver|version|rev|revision) ?\d+( \d+)?\b|\b(final|draft|copy|new|latest|updated)\b/g, " ")
    .replace(/[\s()[\]]+/g, " ")
    .trim();

/** Adds a document. Unless `separate` is set, it first asks about a file that looks like a new version of another. */
export async function addDocument(db: UserDatabase, userId: string, upload: Upload, separate: boolean) {
  const file = describeUpload(upload);
  return refusingDuplicates(db, userId, file.sha256, async (tx) => {
    const existing = await tx.select({ id: documents.id, name: documents.name }).from(documents);
    if (existing.length >= MAX_DOCUMENTS) {
      throw new UserError(409, `Your data store is full (${MAX_DOCUMENTS} documents). Delete one to make room.`);
    }
    const name = nameOf(file.fileName);
    const plain = withoutVersionMarks(name);
    const similar = plain && existing.find((d) => withoutVersionMarks(d.name) === plain);
    if (similar && !separate) {
      throw new UserError(409, `Is this a new version of "${similar.name}"?`, { newVersionOf: similar.id });
    }
    const [document] = await tx.insert(documents).values({ userId, name }).returning({ id: documents.id });
    await addVersion(tx, { ...file, documentId: document!.id, userId, number: 1 }, upload.buffer);
    return document!;
  });
}

/** Adds a new version. The old one stops answering questions at once, before the new one is read. */
export async function replaceDocument(db: UserDatabase, userId: string, documentId: string, upload: Upload) {
  const file = describeUpload(upload);
  return refusingDuplicates(db, userId, file.sha256, async (tx) => {
    // Locked, so two uploads at the same moment get different numbers.
    const [document] = await tx.select({ id: documents.id }).from(documents).where(eq(documents.id, documentId)).for("update");
    if (!document) throw new NotFoundError();
    const [last] = await tx
      .select({ number: max(documentVersions.number) })
      .from(documentVersions)
      .where(eq(documentVersions.documentId, documentId));
    if (last!.number! >= MAX_VERSIONS) {
      throw new UserError(409, `A document can have ${MAX_VERSIONS} versions. Upload this one as a separate document.`);
    }
    await retireCurrent(tx, documentId);
    await addVersion(tx, { ...file, documentId, userId, number: last!.number! + 1 }, upload.buffer);
    return document;
  });
}

/** Going back to an earlier version is always the user's choice. The app never does it by itself. */
export async function restoreVersion(db: UserDatabase, userId: string, documentId: string, versionId: string) {
  const isThis = and(eq(documentVersions.id, versionId), eq(documentVersions.documentId, documentId));
  const [version] = await db.asUser(userId, (tx) =>
    tx.select({ sha256: documentVersions.sha256 }).from(documentVersions).where(isThis),
  );
  if (!version) throw new NotFoundError();
  await refusingDuplicates(db, userId, version.sha256, async (tx) => {
    await tx.select({ id: documents.id }).from(documents).where(eq(documents.id, documentId)).for("update");
    await retireCurrent(tx, documentId);
    const [restored] = await tx.update(documentVersions).set({ isCurrent: true }).where(isThis).returning();
    if (!restored) throw new NotFoundError();
    if (restored.status === "failed") {
      await tx.update(documentVersions).set({ status: "queued", attempts: 0, error: null }).where(isThis);
    }
  });
}

async function addVersion(tx: UserTransaction, version: typeof documentVersions.$inferInsert, data: Buffer) {
  const [added] = await tx.insert(documentVersions).values(version).returning({ id: documentVersions.id });
  await tx.insert(versionFiles).values({ versionId: added!.id, userId: version.userId, data });
}

async function retireCurrent(tx: UserTransaction, documentId: string) {
  const current = and(eq(documentVersions.documentId, documentId), eq(documentVersions.isCurrent, true));
  // Takes it away from a worker that is reading it. It waits until it is restored.
  await tx
    .update(documentVersions)
    .set({ status: "queued", leaseUntil: null })
    .where(and(current, eq(documentVersions.status, "reading")));
  await tx.update(documentVersions).set({ isCurrent: false }).where(current);
}

/** Runs `save`, unless the same file already is the current version of a document. */
async function refusingDuplicates<T>(
  db: UserDatabase,
  userId: string,
  sha256: string,
  save: (tx: UserTransaction) => Promise<T>,
): Promise<T> {
  const refuseIfThere = async (tx: UserTransaction) => {
    const [same] = await tx
      .select({ id: documents.id, name: documents.name })
      .from(documentVersions)
      .innerJoin(documents, eq(documents.id, documentVersions.documentId))
      .where(and(eq(documentVersions.sha256, sha256), eq(documentVersions.isCurrent, true)));
    if (same) throw new UserError(409, `This file is already in your data store as "${same.name}".`, { documentId: same.id });
  };
  try {
    return await db.asUser(userId, async (tx) => {
      await refuseIfThere(tx);
      return save(tx);
    });
  } catch (error) {
    // The same file was uploaded twice at the same moment.
    const isDuplicate = (error as { cause?: { constraint?: string } }).cause?.constraint === "document_versions_same_file_idx";
    if (isDuplicate) await db.asUser(userId, refuseIfThere);
    throw error;
  }
}
