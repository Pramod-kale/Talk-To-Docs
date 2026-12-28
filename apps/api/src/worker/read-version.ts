import { and, asc, eq } from "drizzle-orm";
import { type Embed, textToEmbed } from "../answering/search.js";
import type { UserDatabase } from "../db/client.js";
import { documents, documentVersions, pages, passages, versionFiles } from "../db/schema.js";
import { ModelUnavailableError } from "../models/ollama.js";
import type { Block, ReadPage } from "../reading/blocks.js";
import { UnreadableError } from "../reading/errors.js";
import { openFile } from "../reading/open-file.js";
import { buildPassages } from "../reading/passages.js";
import type { ReadScan } from "../reading/scans.js";

export const MAX_PAGES = 300;
/** Renewed while the worker is alive, so a file is picked up soon after a worker stops. */
export const LEASE_SECONDS = 60;
const MAX_ATTEMPTS = 3;
const MAX_BROKEN_PAGES = 5;

const EMBED_AT_ONCE = 16;
const NO_SEARCH_MODEL = "The local model that search needs is not running. Start Ollama, then try again.";

export interface ReadingModels {
  readScan: ReadScan;
  embed: Embed;
}

/** The document was deleted, or another worker took over. */
class LostClaimError extends Error {}

export interface Claim {
  id: string;
  userId: string;
  attempt: number;
}

export async function readVersion(db: UserDatabase, models: ReadingModels, claim: Claim): Promise<void> {
  const renewal = setInterval(() => {
    update(db, claim, { leaseUntil: new Date(Date.now() + LEASE_SECONDS * 1000) }).catch(() => {});
  }, (LEASE_SECONDS * 1000) / 3);
  try {
    await readAll(db, models, claim);
  } catch (error) {
    if (error instanceof LostClaimError) return;
    const final = error instanceof UnreadableError || claim.attempt >= MAX_ATTEMPTS;
    if (!(error instanceof UnreadableError)) {
      console.error(`Reading version ${claim.id} failed on attempt ${claim.attempt}:`, describe(error));
    }
    await update(db, claim, {
      status: final ? "failed" : "queued",
      leaseUntil: null,
      error: !final
        ? null
        : error instanceof UnreadableError
          ? error.message
          : "Something went wrong while reading this file. Try again, or upload a different copy.",
    }).catch((e) => {
      if (!(e instanceof LostClaimError)) throw e;
    });
  } finally {
    clearInterval(renewal);
  }
}

/** Names and codes only: database errors can carry document text. */
const describe = (error: unknown) => {
  const e = error as { name?: string; code?: string; cause?: { code?: string } };
  return [e.name, e.cause?.code ?? e.code].filter(Boolean).join(" ");
};

/** Changes the version, but only while this worker still holds it. */
async function update(db: UserDatabase, claim: Claim, values: Partial<typeof documentVersions.$inferInsert>) {
  await db.asUser(claim.userId, async (tx) => {
    const changed = await tx.update(documentVersions).set(values).where(stillOurs(claim)).returning();
    if (changed.length === 0) throw new LostClaimError();
  });
}

const stillOurs = (claim: Claim) =>
  and(
    eq(documentVersions.id, claim.id),
    eq(documentVersions.status, "reading"),
    eq(documentVersions.attempts, claim.attempt),
  );

async function readAll(db: UserDatabase, models: ReadingModels, claim: Claim) {
  const { file, done } = await db.asUser(claim.userId, async (tx) => {
    const [file] = await tx
      .select({ kind: documentVersions.kind, data: versionFiles.data })
      .from(documentVersions)
      .innerJoin(versionFiles, eq(versionFiles.versionId, documentVersions.id))
      .where(stillOurs(claim));
    // Pages kept from an earlier attempt are not read again.
    const done = await tx.select({ number: pages.number }).from(pages).where(eq(pages.versionId, claim.id));
    return { file, done: new Set(done.map((p) => p.number)) };
  });
  if (!file) throw new LostClaimError();

  let open = await openFile(file.kind, file.data);
  try {
    const { pageCount } = open;
    if (pageCount === 0) throw new UnreadableError("There is no text in this file.");
    if (pageCount > MAX_PAGES) {
      throw new UnreadableError(`This file has ${pageCount} pages. The limit is ${MAX_PAGES}. Split it and upload the parts.`);
    }
    await update(db, claim, { pageCount, pagesRead: done.size });

    let broken = 0;
    for (let number = 1; number <= pageCount; number++) {
      if (done.has(number)) continue;
      let page: ReadPage;
      try {
        const read = await open.read(number);
        page = read.picture ? await scannedPage(read.page, read.picture, models.readScan) : read.page;
      } catch (error) {
        if (++broken > MAX_BROKEN_PAGES) throw error;
        // One bad page should not cost the user the rest of the document.
        page = { number, source: "text", blocks: [], warning: "This page could not be read." };
        open.close();
        open = await openFile(file.kind, file.data);
      }
      done.add(number);
      await db.asUser(claim.userId, async (tx) => {
        const changed = await tx
          .update(documentVersions)
          .set({ pagesRead: done.size })
          .where(stillOurs(claim))
          .returning({ id: documentVersions.id });
        if (changed.length === 0) throw new LostClaimError();
        await tx.insert(pages).values({ ...page, blocks: storable(page.blocks), versionId: claim.id, userId: claim.userId });
      });
    }
  } finally {
    open.close();
  }
  await finish(db, models.embed, claim);
}

/** Postgres refuses zero bytes and half characters, which damaged files can contain. */
const storable = (blocks: Block[]): Block[] =>
  JSON.parse(JSON.stringify(blocks), (_, value) =>
    typeof value === "string" ? value.replaceAll("\0", "").toWellFormed() : value,
  );

async function scannedPage(page: ReadPage, picture: Uint8Array, readScan: ReadScan): Promise<ReadPage> {
  try {
    const { blocks, warning } = await readScan(picture);
    if (blocks.length === 0 && page.blocks.length > 0) return { ...page, warning };
    return { ...page, source: "image", blocks, warning };
  } catch (error) {
    if (!(error instanceof ModelUnavailableError)) throw error;
    return { ...page, warning: "This page is a scan, and the model that reads scans is not running." };
  }
}

/** Cuts the pages into passages that can be searched, and marks the version ready. */
async function finish(db: UserDatabase, embed: Embed, claim: Claim) {
  const { read, name } = await db.asUser(claim.userId, async (tx) => {
    const [document] = await tx
      .select({ name: documents.name })
      .from(documents)
      .innerJoin(documentVersions, eq(documentVersions.documentId, documents.id))
      .where(eq(documentVersions.id, claim.id));
    if (!document) throw new LostClaimError();
    const read = await tx.select().from(pages).where(eq(pages.versionId, claim.id)).orderBy(asc(pages.number));
    return { read, name: document.name };
  });
  const found = buildPassages(read);
  if (found.length === 0) {
    throw new UnreadableError(read.find((p) => p.warning)?.warning ?? "There is no text in this file.");
  }

  const rows: (typeof passages.$inferInsert)[] = [];
  for (let i = 0; i < found.length; i += EMBED_AT_ONCE) {
    const batch = found.slice(i, i + EMBED_AT_ONCE);
    const vectors = await embed(batch.map((p) => textToEmbed(name, p))).catch((error) => {
      // The pages are kept, so trying again later is quick.
      if (error instanceof ModelUnavailableError) throw new UnreadableError(NO_SEARCH_MODEL);
      throw error;
    });
    batch.forEach((p, j) => rows.push({ ...p, embedding: vectors[j]!, versionId: claim.id, userId: claim.userId }));
  }

  await db.asUser(claim.userId, async (tx) => {
    // First, because it locks the version: from here on it can't be deleted or taken over.
    const changed = await tx
      .update(documentVersions)
      .set({ status: "ready", leaseUntil: null, error: null })
      .where(stillOurs(claim))
      .returning({ id: documentVersions.id });
    if (changed.length === 0) throw new LostClaimError();
    await tx.delete(passages).where(eq(passages.versionId, claim.id));
    for (let i = 0; i < rows.length; i += 100) await tx.insert(passages).values(rows.slice(i, i + 100));
  });
}
