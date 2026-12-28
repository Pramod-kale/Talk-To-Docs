import { and, asc, eq } from "drizzle-orm";
import type { UserDatabase } from "../db/client.js";
import { documentVersions, pages, passages, versionFiles } from "../db/schema.js";
import type { Block, ReadPage } from "../reading/blocks.js";
import { UnreadableError } from "../reading/errors.js";
import { openFile } from "../reading/open-file.js";
import { buildPassages } from "../reading/passages.js";
import { ModelUnavailableError, type ReadScan } from "../reading/scans.js";

export const MAX_PAGES = 300;
/** Renewed while the worker is alive, so a file is picked up soon after a worker stops. */
export const LEASE_SECONDS = 60;
const MAX_ATTEMPTS = 3;
const MAX_BROKEN_PAGES = 5;

/** The document was deleted, or another worker took over. */
class LostClaimError extends Error {}

export interface Claim {
  id: string;
  userId: string;
  attempt: number;
}

export async function readVersion(db: UserDatabase, readScan: ReadScan, claim: Claim): Promise<void> {
  const renewal = setInterval(() => {
    update(db, claim, { leaseUntil: new Date(Date.now() + LEASE_SECONDS * 1000) }).catch(() => {});
  }, (LEASE_SECONDS * 1000) / 3);
  try {
    await readAll(db, readScan, claim);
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

async function readAll(db: UserDatabase, readScan: ReadScan, claim: Claim) {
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
        page = read.picture ? await scannedPage(read.page, read.picture, readScan) : read.page;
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
  await finish(db, claim);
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

/** Cuts the pages into passages and marks the version ready, all at once. */
async function finish(db: UserDatabase, claim: Claim) {
  await db.asUser(claim.userId, async (tx) => {
    const read = await tx.select().from(pages).where(eq(pages.versionId, claim.id)).orderBy(asc(pages.number));
    const found = buildPassages(read);
    if (found.length === 0) {
      throw new UnreadableError(read.find((p) => p.warning)?.warning ?? "There is no text in this file.");
    }
    await tx.delete(passages).where(eq(passages.versionId, claim.id));
    for (let i = 0; i < found.length; i += 200) {
      await tx
        .insert(passages)
        .values(found.slice(i, i + 200).map((p) => ({ ...p, versionId: claim.id, userId: claim.userId })));
    }
    const changed = await tx
      .update(documentVersions)
      .set({ status: "ready", leaseUntil: null, error: null })
      .where(stillOurs(claim))
      .returning({ id: documentVersions.id });
    if (changed.length === 0) throw new LostClaimError();
  });
}
