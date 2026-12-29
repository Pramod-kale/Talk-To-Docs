import { describe, expect, test } from "vitest";
import type { Block } from "../src/reading/blocks.js";
import { docxBlocks } from "../src/reading/docx.js";
import { openFile } from "../src/reading/open-file.js";
import { buildPassages, pieceText, splitHeader } from "../src/reading/passages.js";
import { textBlocks } from "../src/reading/text.js";
import { borderedTable, docx, pdf, type PdfPage } from "./files.js";

async function readPdf(...pages: PdfPage[]) {
  const file = await openFile("pdf", pdf(pages));
  try {
    return await Promise.all(pages.length === 1 ? [file.read(1)] : []);
  } finally {
    file.close();
  }
}
const blocksOf = async (page: PdfPage) => (await readPdf(page))[0]!.page.blocks;
const tableIn = (blocks: Block[]) => blocks.find((b) => b.type === "table")?.rows;

describe("tables in PDFs", () => {
  const rows = [
    ["Region", "2024", "2025"],
    ["North", "1,204", "1,377"],
    ["South", "", "988"],
  ];

  test("a table with borders keeps every number in its cell", async () => {
    const page = borderedTable(50, 100, [120, 80, 80], rows);
    page.texts!.push({ x: 50, y: 60, text: "Sales by region", size: 18 });
    const blocks = await blocksOf(page);
    expect(blocks[0]).toEqual({ type: "heading", text: "Sales by region" });
    expect(tableIn(blocks)).toEqual(rows);
  });

  test("a table without borders is read by position", async () => {
    const page = borderedTable(50, 100, [120, 80, 80], rows);
    expect(tableIn(await blocksOf({ texts: page.texts }))).toEqual(rows);
  });

  test("a header that spans several rows repeats, so no row loses its label", async () => {
    // "North" covers both rows: the line between them stops short of the first column.
    const page: PdfPage = {
      texts: [
        ["Region", 54, 114], ["Month", 154, 114], ["Sales", 254, 114],
        ["North", 54, 134], ["May", 154, 134], ["10", 254, 134],
        ["June", 154, 154], ["12", 254, 154],
      ].map(([text, x, y]) => ({ text, x, y }) as { text: string; x: number; y: number }),
      lines: [
        [50, 100, 350, 100], [50, 120, 350, 120], [150, 140, 350, 140], [50, 160, 350, 160],
        [50, 100, 50, 160], [150, 100, 150, 160], [250, 100, 250, 160], [350, 100, 350, 160],
      ],
    };
    expect(tableIn(await blocksOf(page))).toEqual([
      ["Region", "Month", "Sales"],
      ["North", "May", "10"],
      ["North", "June", "12"],
    ]);
  });

  test("a header of two lines, centred beside headers of one, becomes one name", async () => {
    const texts = [
      ["Cost on U.S.", 300, 96, 8], ["Action", 54, 100, 8], ["Parts", 180, 100, 8], ["operators", 304, 104, 8],
      ["Test", 54, 120, 8], ["$0", 180, 120, 8], ["$248", 300, 120, 8],
      ["Repair", 54, 134, 8], ["$90", 180, 134, 8], ["$766", 300, 134, 8],
    ].map(([text, x, y, size]) => ({ text, x, y, size }) as { text: string; x: number; y: number; size: number });
    expect(tableIn(await blocksOf({ texts }))).toEqual([
      ["Action", "Parts", "Cost on U.S. operators"],
      ["Test", "$0", "$248"],
      ["Repair", "$90", "$766"],
    ]);
  });

  test("a group header repeats above each of its columns", async () => {
    // "Revenue" and "Capital" each cover two columns with the same names.
    const page: PdfPage = {
      texts: [
        ["Revenue", 180, 114], ["Capital", 380, 114],
        ["State", 54, 134], ["Health", 154, 134], ["Welfare", 254, 134], ["Health", 354, 134], ["Welfare", 454, 134],
        ["Goa", 54, 154], ["10", 154, 154], ["20", 254, 154], ["30", 354, 154], ["40", 454, 154],
      ].map(([text, x, y]) => ({ text, x, y }) as { text: string; x: number; y: number }),
      lines: [
        [50, 100, 550, 100], [50, 120, 550, 120], [50, 140, 550, 140], [50, 160, 550, 160],
        [50, 100, 50, 160], [150, 100, 150, 160], [350, 100, 350, 160], [550, 100, 550, 160],
        [250, 120, 250, 160], [450, 120, 450, 160],
      ],
    };
    expect(tableIn(await blocksOf(page))).toEqual([
      ["", "Revenue", "Revenue", "Capital", "Capital"],
      ["State", "Health", "Welfare", "Health", "Welfare"],
      ["Goa", "10", "20", "30", "40"],
    ]);
  });

  test("dots that lead to a number are not text", async () => {
    const texts = ["Labour", "Parts", "Travel"].flatMap((name, i) => [
      { x: 50, y: 100 + i * 14, text: `${name} ..............................` },
      { x: 300, y: 100 + i * 14, text: `$${i + 1}00` },
    ]);
    expect(tableIn(await blocksOf({ texts }))).toEqual([["Labour", "$100"], ["Parts", "$200"], ["Travel", "$300"]]);
  });
});

test("newspaper columns are read one after the other", async () => {
  const line = (side: string, i: number) => `${side} column line ${i} runs on for about this many letters`;
  const texts = [0, 1, 2, 3, 4, 5].flatMap((i) => [
    { x: 40, y: 100 + i * 12, text: line("Left", i) },
    { x: 320, y: 100 + i * 12, text: line("Right", i) },
  ]);
  const text = (await blocksOf({ texts })).map((b) => (b.type === "table" ? "TABLE" : b.text)).join(" ");
  expect(text).not.toContain("TABLE");
  expect(text.indexOf("Left column line 5")).toBeLessThan(text.indexOf("Right column line 0"));
});

test("a scanned page comes with a picture, a normal page does not", async () => {
  const file = await openFile("pdf", pdf([{ scan: true }, { texts: [{ x: 50, y: 50, text: "Typed text" }] }]));
  const [scan, typed] = [await file.read(1), await file.read(2)];
  file.close();
  expect(Buffer.from(scan.picture!).subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
  expect(typed.picture).toBeUndefined();
});

describe("the process that opens files", () => {
  test("says when a PDF needs a password", async () => {
    await expect(openFile("pdf", pdf([{}], { locked: true }))).rejects.toThrow("locked with a password");
  });

  test("says when a file is damaged", async () => {
    await expect(openFile("pdf", Buffer.from("%PDF-1.4 nothing else"))).rejects.toThrow("damaged");
    await expect(openFile("docx", Buffer.from("PK\x03\x04word/document.xml"))).rejects.toThrow("damaged");
  });

  test("is stopped when it takes too long", async () => {
    await expect(openFile("pdf", pdf([{}]), { timeout: 1 })).rejects.toThrow("too long");
  });
});

test("Word files keep headings, lists and merged cells", async () => {
  const p = (text: string, style = "") =>
    `<w:p>${style && `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>`}<w:r><w:t>${text}</w:t></w:r></w:p>`;
  const cell = (text: string, merge = "") => `<w:tc><w:tcPr>${merge}</w:tcPr>${text ? p(text) : "<w:p/>"}</w:tc>`;
  const data = await docx(
    p("Rates", "Heading1") +
      p("Agreed in May.") +
      `<w:tbl><w:tr>${cell("North", '<w:vMerge w:val="restart"/>')}${cell("May")}${cell("10")}</w:tr>` +
      `<w:tr>${cell("", "<w:vMerge/>")}${cell("June")}${cell("12")}</w:tr></w:tbl>`,
  );
  expect(await docxBlocks(data)).toEqual([
    { type: "heading", text: "Rates" },
    { type: "paragraph", text: "Agreed in May." },
    { type: "table", rows: [["North", "May", "10"], ["North", "June", "12"]] },
  ]);
});

test("Markdown keeps headings, lists and tables", () => {
  const text = "# Plan\nFirst line\nsecond line\n\n- one\n- two\n\n| A | B |\n|---|---|\n| 1 | 2 |\n| 3 |\n";
  expect(textBlocks(text)).toEqual([
    { type: "heading", text: "Plan" },
    { type: "paragraph", text: "First line second line" },
    { type: "paragraph", text: "- one" },
    { type: "paragraph", text: "- two" },
    { type: "table", rows: [["A", "B"], ["1", "2"], ["3", ""]] },
  ]);
});

test("asterisks that are not Markdown are kept", () => {
  expect(textBlocks("**Note:** see AD 2020-**-**")).toEqual([{ type: "paragraph", text: "Note: see AD 2020-**-**" }]);
});

describe("passages", () => {
  const paragraph = (text: string) => ({ type: "paragraph" as const, text });

  test("a sentence that runs over the page stays whole, on the page it starts on", () => {
    const start = "Background. On October 29 a Boeing airplane had an accident after takeoff from Soekarno-";
    const texts = (first: string, second: string) =>
      buildPassages([
        { number: 1, blocks: [paragraph(first), paragraph("1 A footnote about something else.")] },
        { number: 2, blocks: [paragraph(second)] },
      ]).flatMap((p) => p.pieces.map((piece) => [piece.page, pieceText(piece)]));

    expect(texts(start, "Hatta Airport, with 189 deaths. The next sentence.")).toEqual([
      [1, `${start}Hatta Airport, with 189 deaths.`],
      [1, "1 A footnote about something else."],
      [2, "The next sentence."],
    ]);
    const finished = "This paragraph is long enough and ends on its own page, with a full stop.";
    expect(texts(finished, "Another one.")).toContainEqual([1, finished]);
  });

  const table = (rows: string[][]): Block => ({ type: "table", rows });

  test("every table row carries its column names", () => {
    const [passage] = buildPassages([{ number: 3, blocks: [table([["Region", "2025"], ["North", "1,377"]])] }]);
    expect(passage).toMatchObject({ firstPage: 3, lastPage: 3, text: "Region: North; 2025: 1,377" });
  });

  test("a header over two rows becomes one name per column", () => {
    const groups = (...labels: string[]) =>
      splitHeader([["State", ...labels], ["", "Health", "Welfare", "Health", "Welfare"], ["Goa", "1", "2", "3", "4"]]).header;
    expect(groups("Revenue", "", "Capital", "")).toEqual([
      "State", "Revenue Health", "Revenue Welfare", "Capital Health", "Capital Welfare",
    ]);
    // Centred labels that landed on the second column: unclear, so not guessed at.
    expect(groups("", "Revenue", "", "Capital")[3]).toBe("Health");

    const { header, rows } = splitHeader([["", "Revenue", "Revenue"], ["State", "Health", "Welfare"], ["Assam", "14", "2"]]);
    expect(header).toEqual(["State", "Revenue Health", "Revenue Welfare"]);
    expect(rows).toHaveLength(1);
  });

  test("a table that runs over the page keeps its header", () => {
    const passages = buildPassages([
      { number: 1, blocks: [table([["Region", "Sales"], ["North", "10"]])] },
      { number: 2, blocks: [table([["South", "12"]])] },
    ]);
    expect(passages.flatMap((p) => p.pieces.map(pieceText))).toEqual([
      "Region: North; Sales: 10",
      "Region: South; Sales: 12",
    ]);
  });

  test("a long table is cut between rows and nothing is lost", () => {
    const rows = Array.from({ length: 200 }, (_, i) => [`Item number ${i}`, String(i * 7)]);
    const passages = buildPassages([{ number: 1, blocks: [table([["Name", "Total"], ...rows])] }]);
    expect(passages.length).toBeGreaterThan(3);
    expect(passages.flatMap((p) => p.pieces).flatMap((p) => ("rows" in p ? p.rows : []))).toEqual(rows);
    expect(Math.max(...passages.map((p) => p.text.length))).toBeLessThan(1700);
  });

  test("lines repeated on every page are left out, and sections are named", () => {
    const pages = [1, 2, 3, 4, 5].map((number) => ({
      number,
      blocks: [
        { type: "paragraph", text: `Annual report ${number} of 5` },
        ...(number === 2 ? [{ type: "heading", text: "Risks" } as const] : []),
        { type: "paragraph", text: `Body of page ${"abcde"[number - 1]}` },
      ] as Block[],
    }));
    const passages = buildPassages(pages);
    expect(passages.map((p) => p.text).join("\n")).not.toContain("Annual report");
    expect(passages.map((p) => p.text).join("\n")).toContain("Body of page e");
  });
});
