import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, test } from "vitest";
import { ModelUnavailableError } from "../src/models/ollama.js";
import type { ReadScan } from "../src/reading/scans.js";
import type { Claim } from "../src/db/client.js";
import { LEASE_SECONDS } from "../src/worker/lease.js";
import { MAX_PAGES, readVersion } from "../src/worker/read-version.js";
import { borderedTable, pdf } from "./files.js";
import { fakeEmbed, signUp, startApp } from "./helpers.js";

const { app, db, close } = startApp();
const admin = new pg.Pool({ connectionString: inject("urls").admin });
afterAll(() => Promise.all([close(), admin.end()]));

let ana: Awaited<ReturnType<typeof signUp>>;
beforeAll(async () => void (ana = await signUp(app, "ana")));

const noModel: ReadScan = async () => {
  throw new ModelUnavailableError();
};
const model: ReadScan = async () => ({ blocks: [{ type: "paragraph", text: "Read from the scan" }] });

// Moves the text a little each time, because the same file is refused twice.
let count = 0;
const typed = (text: string) => ({ texts: [{ x: 50, y: 50 + ++count / 100, text }] });

async function upload(data: Buffer) {
  const res = await ana.agent.post("/api/documents?separate=true").attach("file", data, "file.pdf");
  expect(res.status, res.text).toBe(201);
  const id = res.body.document.id as string;
  const { rows } = await admin.query("select id from document_versions where document_id = $1", [id]);
  return { id, versionId: rows[0].id as string };
}

/** Other tests add files too, so take files until ours comes up. */
async function claim(versionId: string): Promise<Claim | undefined> {
  for (;;) {
    const next = await db.claimNextVersion(LEASE_SECONDS);
    if (!next || next.id === versionId) return next;
  }
}

const read = async (versionId: string, readScan = noModel, embed = fakeEmbed) =>
  readVersion(db, { readScan, embed }, (await claim(versionId))!);
const details = async (id: string) => (await ana.agent.get(`/api/documents/${id}`)).body.document;
const page = async (id: string, number: number) => (await ana.agent.get(`/api/documents/${id}/pages/${number}`)).body;

test("an uploaded PDF is read into pages and passages", async () => {
  const rows = [["Region", "2025"], ["North", "1,377"], ["South", "988"]];
  const { id, versionId } = await upload(pdf([typed("Sales went up"), borderedTable(50, 100, [100, 100], rows)]));
  await read(versionId);
  expect(await details(id)).toMatchObject({ status: "ready", pageCount: 2, pagesRead: 2, warningCount: 0 });
  expect((await page(id, 1)).page.blocks).toEqual([{ type: "paragraph", text: "Sales went up" }]);
  expect((await page(id, 2)).page).toMatchObject({ source: "text", blocks: [{ type: "table", rows }] });
  const { rows: found } = await admin.query("select text from passages where version_id = $1", [versionId]);
  expect(found.map((p) => p.text).join("\n")).toContain("Region: North; 2025: 1,377");
});

describe("scanned pages", () => {
  test("are read by the model and marked as such", async () => {
    const { id, versionId } = await upload(pdf([{ scan: true }, typed("Typed")]));
    await read(versionId, model);
    expect((await page(id, 1)).page).toMatchObject({ source: "image", blocks: [{ text: "Read from the scan" }] });
    expect((await page(id, 2)).page.source).toBe("text");
  });

  test("get a warning without the model, and can be tried again", async () => {
    const { id, versionId } = await upload(pdf([typed("Typed page"), { scan: true }]));
    await read(versionId);
    expect(await details(id)).toMatchObject({ status: "ready", warningCount: 1 });
    expect((await page(id, 2)).page.warning).toContain("not running");
    expect((await page(id, 2)).pagesWithWarnings).toEqual([2]);

    expect((await ana.agent.post(`/api/documents/${id}/retry`)).status).toBe(202);
    await read(versionId, model);
    expect(await details(id)).toMatchObject({ status: "ready", warningCount: 0, pagesRead: 2 });
    expect((await ana.agent.post(`/api/documents/${id}/retry`)).status).toBe(409);
  });

  test("make the file fail, with the reason, if there is nothing else in it", async () => {
    const { id, versionId } = await upload(pdf([{ scan: true, ...typed("") }]));
    await read(versionId);
    expect(await details(id)).toMatchObject({ status: "failed", error: expect.stringContaining("scan") });
  });
});

test("a file that can't be opened fails at once, with the reason", async () => {
  const { id, versionId } = await upload(pdf([typed("Secret")], { locked: true }));
  await read(versionId);
  expect(await details(id)).toMatchObject({ status: "failed", error: expect.stringContaining("password") });
});

test("a file with too many pages is refused", async () => {
  const { id, versionId } = await upload(pdf(Array.from({ length: MAX_PAGES + 1 }, () => ({}))));
  await read(versionId);
  expect(await details(id)).toMatchObject({ status: "failed", error: expect.stringContaining("limit is 300") });
});

test("without the search model the file fails with the reason, and trying again finishes it", async () => {
  const { id, versionId } = await upload(pdf([typed("Needs a vector")]));
  await read(versionId, noModel, async () => {
    throw new ModelUnavailableError();
  });
  expect(await details(id)).toMatchObject({ status: "failed", pagesRead: 1, error: expect.stringContaining("Ollama") });
  expect((await ana.agent.post(`/api/documents/${id}/retry`)).status).toBe(202);
  await read(versionId);
  expect(await details(id)).toMatchObject({ status: "ready", error: null });
});

describe("when a worker stops", () => {
  const expire = (id: string) =>
    admin.query("update document_versions set lease_until = now() - interval '1 second' where id = $1", [id]);

  test("nobody else takes the file until the lease runs out, and the old worker can't write any more", async () => {
    const { id, versionId } = await upload(pdf([typed("Lease")]));
    const first = (await claim(versionId))!;
    expect(await claim(versionId)).toBeUndefined();
    await expire(versionId);
    const second = (await claim(versionId))!;
    expect(second.attempt).toBe(2);
    await readVersion(db, { readScan: noModel, embed: fakeEmbed }, first);
    expect(await details(id)).toMatchObject({ status: "reading", pagesRead: 0 });
    await readVersion(db, { readScan: noModel, embed: fakeEmbed }, second);
    expect(await details(id)).toMatchObject({ status: "ready" });
  });

  test("a file that stops three workers is given up", async () => {
    const { id, versionId } = await upload(pdf([typed("Poison")]));
    for (let i = 0; i < 3; i++) {
      expect(await claim(versionId)).toBeDefined();
      await expire(versionId);
    }
    expect(await claim(versionId)).toBeUndefined();
    expect(await details(id)).toMatchObject({ status: "failed", error: expect.stringContaining("several times") });
  });
});

describe("deleting", () => {
  const rowsLeft = async (versionId: string) => {
    const tables = ["version_files", "pages", "passages"].map((t) => `select version_id from ${t}`).join(" union all ");
    const { rows } = await admin.query(
      `select from (${tables} union all select id from document_versions) t where version_id = $1`,
      [versionId],
    );
    return rows.length;
  };

  test("removes the file and everything taken from it", async () => {
    const { id, versionId } = await upload(pdf([typed("Gone")]));
    await read(versionId);
    expect(await rowsLeft(versionId)).toBe(4);
    expect((await ana.agent.delete(`/api/documents/${id}`)).status).toBe(204);
    expect(await rowsLeft(versionId)).toBe(0);
    expect((await ana.agent.get(`/api/documents/${id}/file`)).status).toBe(404);
  });

  test("while the file is being read leaves nothing behind", async () => {
    const { id, versionId } = await upload(pdf([typed("First"), { scan: true }, typed("Last")]));
    await read(versionId, async (picture) => {
      expect((await ana.agent.delete(`/api/documents/${id}`)).status).toBe(204);
      return model(picture);
    });
    expect(await rowsLeft(versionId)).toBe(0);
  });
});
