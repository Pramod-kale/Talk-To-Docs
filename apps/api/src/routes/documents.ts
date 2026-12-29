import { and, asc, countDistinct, desc, eq, isNotNull, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import type { UserDatabase, UserTransaction } from "../db/client.js";
import { citations, documents, documentVersions, type FileKind, pages, passages, versionFiles } from "../db/schema.js";
import { NotFoundError, UserError } from "../errors.js";
import { idFrom } from "./ids.js";
import { addDocument, receiveFile, replaceDocument, restoreVersion } from "./upload.js";

const documentFields = {
  id: documents.id,
  name: documents.name,
  createdAt: documents.createdAt,
  version: documentVersions.number,
  kind: documentVersions.kind,
  status: documentVersions.status,
  pageCount: documentVersions.pageCount,
  pagesRead: documentVersions.pagesRead,
  error: documentVersions.error,
  warningCount: sql<number>`(
    select count(*)::int from ${pages}
    where ${pages.versionId} = ${documentVersions.id} and ${pages.warning} is not null
  )`,
};

const currentVersion = and(
  eq(documentVersions.documentId, documents.id),
  eq(documentVersions.isCurrent, true),
);

const contentTypes: Record<FileKind, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  text: "text/plain; charset=utf-8",
};

function numberFrom(value: unknown): number {
  const number = z.coerce.number().int().positive().max(100_000).safeParse(value);
  if (!number.success) throw new NotFoundError();
  return number.data;
}

/** The current version, or an earlier one by its number. Someone else's looks exactly like one that doesn't exist. */
async function findVersion(tx: UserTransaction, id: unknown, number?: unknown) {
  const wanted = number === undefined ? eq(documentVersions.isCurrent, true) : eq(documentVersions.number, numberFrom(number));
  const [version] = await tx
    .select()
    .from(documentVersions)
    .where(and(eq(documentVersions.documentId, idFrom(id)), wanted));
  if (!version) throw new NotFoundError();
  return version;
}

// Queries here don't filter by owner: the database does it for every table.
export function documentRoutes(db: UserDatabase) {
  const router = Router();

  router.get("/", async (_req, res) => {
    const rows = await db.asUser(res.locals.userId, (tx) =>
      tx
        .select(documentFields)
        .from(documents)
        .innerJoin(documentVersions, currentVersion)
        .orderBy(desc(documents.createdAt)),
    );
    res.json({ documents: rows });
  });

  /** Empties the data store of this user. Without an owner filter, because the database adds it. */
  router.delete("/", async (_req, res) => {
    await db.asUser(res.locals.userId, (tx) => tx.delete(documents));
    res.status(204).end();
  });

  router.post("/", receiveFile, async (req, res) => {
    const document = await addDocument(db, res.locals.userId, req.file!, req.query.separate === "true");
    res.status(201).json({ document });
  });

  router.post("/:id/versions", receiveFile, async (req, res) => {
    const document = await replaceDocument(db, res.locals.userId, idFrom(req.params.id), req.file!);
    res.status(201).json({ document });
  });

  router.post("/:id/versions/:versionId/restore", async (req, res) => {
    await restoreVersion(db, res.locals.userId, idFrom(req.params.id), idFrom(req.params.versionId));
    res.json({ ok: true });
  });

  router.get("/:id", async (req, res) => {
    const id = idFrom(req.params.id);
    const result = await db.asUser(res.locals.userId, async (tx) => {
      const [document] = await tx
        .select(documentFields)
        .from(documents)
        .innerJoin(documentVersions, currentVersion)
        .where(eq(documents.id, id));
      const versions = await tx
        .select({
          id: documentVersions.id,
          number: documentVersions.number,
          fileName: documentVersions.fileName,
          kind: documentVersions.kind,
          status: documentVersions.status,
          pageCount: documentVersions.pageCount,
          isCurrent: documentVersions.isCurrent,
          createdAt: documentVersions.createdAt,
        })
        .from(documentVersions)
        .where(eq(documentVersions.documentId, id))
        .orderBy(desc(documentVersions.number));
      const [answers] = await tx
        .select({ count: countDistinct(citations.questionId) })
        .from(citations)
        .innerJoin(documentVersions, eq(documentVersions.id, citations.versionId))
        .where(eq(documentVersions.documentId, id));
      return document && { document, versions, answerCount: answers!.count };
    });
    if (!result) throw new NotFoundError();
    res.json(result);
  });

  // Files, pages and passages go with it, through the foreign keys.
  router.delete("/:id", async (req, res) => {
    const id = idFrom(req.params.id);
    const deleted = await db.asUser(res.locals.userId, (tx) =>
      tx.delete(documents).where(eq(documents.id, id)).returning({ id: documents.id }),
    );
    if (deleted.length === 0) throw new NotFoundError();
    res.status(204).end();
  });

  /** Reads a failed file again, or only the pages that had problems. */
  router.post("/:id/retry", async (req, res) => {
    await db.asUser(res.locals.userId, async (tx) => {
      const version = await findVersion(tx, req.params.id);
      if (version.status === "queued" || version.status === "reading") {
        throw new UserError(409, "This file is already being read.");
      }
      const retried = await tx
        .delete(pages)
        .where(and(eq(pages.versionId, version.id), isNotNull(pages.warning)))
        .returning({ number: pages.number });
      if (version.status === "ready" && retried.length === 0) {
        throw new UserError(409, "Every page was read, so there is nothing to try again.");
      }
      await tx.delete(passages).where(eq(passages.versionId, version.id));
      await tx
        .update(documentVersions)
        .set({ status: "queued", attempts: 0, error: null, leaseUntil: null })
        .where(eq(documentVersions.id, version.id));
    });
    res.status(202).json({ ok: true });
  });

  router.get("/:id/file", async (req, res) => {
    const file = await db.asUser(res.locals.userId, async (tx) => {
      const version = await findVersion(tx, req.params.id, req.query.version);
      const [stored] = await tx.select().from(versionFiles).where(eq(versionFiles.versionId, version.id));
      return stored && { ...version, data: stored.data };
    });
    if (!file) throw new NotFoundError();
    res.set({
      "Content-Type": contentTypes[file.kind],
      "Content-Disposition": `${file.kind === "docx" ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      "X-Content-Type-Options": "nosniff",
    });
    res.send(file.data);
  });

  /** What the app read, so the user can compare it with the original. */
  router.get("/:id/pages/:number", async (req, res) => {
    const number = numberFrom(req.params.number);
    const result = await db.asUser(res.locals.userId, async (tx) => {
      const version = await findVersion(tx, req.params.id, req.query.version);
      const [page] = await tx
        .select({ number: pages.number, source: pages.source, blocks: pages.blocks, warning: pages.warning })
        .from(pages)
        .where(and(eq(pages.versionId, version.id), eq(pages.number, number)));
      const warnings = await tx
        .select({ number: pages.number })
        .from(pages)
        .where(and(eq(pages.versionId, version.id), isNotNull(pages.warning)))
        .orderBy(asc(pages.number));
      return page && { page, pagesWithWarnings: warnings.map((w) => w.number) };
    });
    if (!result) throw new NotFoundError();
    res.json(result);
  });

  return router;
}
