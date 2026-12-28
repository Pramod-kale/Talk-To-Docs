import { and, desc, eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import type { UserDatabase } from "../db/client.js";
import { documents, documentVersions } from "../db/schema.js";
import { NotFoundError } from "../errors.js";

const documentFields = {
  id: documents.id,
  name: documents.name,
  createdAt: documents.createdAt,
  version: documentVersions.number,
  status: documentVersions.status,
  pageCount: documentVersions.pageCount,
};

const currentVersion = and(
  eq(documentVersions.documentId, documents.id),
  eq(documentVersions.isCurrent, true),
);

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

  router.get("/:id", async (req, res) => {
    const id = z.uuid().safeParse(req.params.id);
    if (!id.success) throw new NotFoundError();
    const [row] = await db.asUser(res.locals.userId, (tx) =>
      tx
        .select(documentFields)
        .from(documents)
        .innerJoin(documentVersions, currentVersion)
        .where(eq(documents.id, id.data)),
    );
    // Someone else's document looks exactly like one that doesn't exist.
    if (!row) throw new NotFoundError();
    res.json({ document: row });
  });

  return router;
}
