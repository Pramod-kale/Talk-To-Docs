import type { Block } from "./blocks.js";

/** The smallest unit an answer can cite. */
export type Piece =
  | { page: number; text: string }
  /** Every part of a long table keeps the title, which often says the unit. */
  | { page: number; title?: string; header: string[]; rows: string[][] };

export interface Passage {
  position: number;
  section: string | null;
  firstPage: number;
  lastPage: number;
  pieces: Piece[];
  text: string;
}

export interface PageBlocks {
  number: number;
  blocks: Block[];
}

const TARGET = 1500;
/** A new heading starts a new passage once the current one has this much. */
const ENOUGH = 400;

/** Cuts what was read into passages of a size that search and the models handle well. */
export function buildPassages(pages: PageBlocks[]): Passage[] {
  const passages: Passage[] = [];
  let section: string | null = null;
  let current: { section: string | null; pieces: Piece[]; length: number } = { section, pieces: [], length: 0 };

  const finish = () => {
    if (current.pieces.length) {
      passages.push({
        position: passages.length + 1,
        section: current.section,
        firstPage: current.pieces[0]!.page,
        lastPage: current.pieces.at(-1)!.page,
        pieces: current.pieces,
        text: current.pieces.map(pieceText).join("\n"),
      });
    }
    current = { section, pieces: [], length: 0 };
  };
  const add = (piece: Piece) => {
    const length = pieceText(piece).length;
    if (current.length && current.length + length > TARGET) finish();
    current.pieces.push(piece);
    current.length += length;
  };

  let openTable: { title?: string; header: string[]; columns: number; page: number } | undefined;
  for (const page of joinSentences(withoutRunningHeaders(pages))) {
    page.blocks.forEach((block, i) => {
      if (block.type === "table") {
        const columns = block.rows[0]!.length;
        const continues = i === 0 && openTable?.columns === columns && openTable.page === page.number - 1;
        const { title = continues ? openTable!.title : undefined, header, rows } = splitHeader(
          block.rows,
          continues ? openTable!.header : undefined,
        );
        for (const part of splitRows(header, rows)) add({ page: page.number, title, header, rows: part });
        openTable = { title, header, columns, page: page.number };
        return;
      }
      if (block.type === "heading") {
        section = block.text;
        if (current.length >= ENOUGH) finish();
        else if (current.pieces.length === 0) current.section = section;
      }
      for (const text of splitText(block.text)) add({ page: page.number, text });
    });
  }
  finish();
  return passages;
}

/** Text of a piece for search and for the models. Every cell carries its column name. */
export function pieceText(piece: Piece): string {
  if ("text" in piece) return piece.text;
  return [...(piece.title ? [piece.title] : []), ...piece.rows.map((row) => rowText(piece.header, row))].join("\n");
}

export const rowText = (header: string[], row: string[]) =>
  row
    .map((cell, c) => (cell && header[c] ? `${header[c]}: ${cell}` : cell))
    .filter(Boolean)
    .join("; ");

/** Years head columns far more often than they fill them: "2024", "FY 2024", "2023-24". */
const isYear = (cell: string) => /^(?:FY\s?)?(?:19|20)\d\d(?:\s?[-–/]\s?\d{2,4})?$/i.test(cell);
export const isNumeric = (cell: string) => /\d/.test(cell) && !/[a-z]{3}/i.test(cell) && !isYear(cell);

const MAX_HEADER_ROWS = 6;

/**
 * Without borders, nothing says how many columns a header such as "Revenue"
 * covers. If "Revenue" and "Capital" both stand above "Health, Welfare", they
 * cover those, and the label is repeated. Otherwise two columns would have the
 * same name. In any other case it is left alone, as a guess could be wrong.
 */
function repeatGroups([groups, ...below]: string[][]): string[][] {
  if (!groups || below.length === 0) return groups ? [groups] : [];
  const starts = groups.flatMap((label, c) => (label ? [c] : []));
  const spans = starts.map((start, i) => {
    const columns = groups.slice(start, starts[i + 1]).map((_, k) => below.map((row) => row[start + k]!).join(" ").trim());
    return { start, columns, names: columns.every(Boolean) && columns.length > 1 ? JSON.stringify(columns) : undefined };
  });
  const repeated = [...groups];
  for (const { start, columns, names } of spans) {
    if (!names || spans.filter((s) => s.names === names).length < 2) continue;
    columns.forEach((_, k) => (repeated[start + k] = groups[start]!));
  }
  return [repeated, ...below];
}

/** Finds the title and header rows, and joins the headers into one name for each column. */
export function splitHeader(rows: string[][], previous?: string[]) {
  const filled = (row: string[]) => row.filter(Boolean);
  const firstData = rows.findIndex((row) => filled(row).filter(isNumeric).length * 3 >= filled(row).length);
  // A table that carries on from the page before, without repeating its header.
  if (previous && firstData <= 0) return { header: previous, rows };
  const noHeader = { header: rows[0]!.map(() => ""), rows };
  if (firstData === 0 || rows.length === 1) return noHeader;

  // A first row with a single filled cell is a title across the whole table.
  const hasTitle = rows[0]!.length > 1 && filled(rows[0]!).length === 1 && firstData !== 1 && rows.length > 2;
  const from = hasTitle ? 1 : 0;
  const until = firstData === -1 ? from + 1 : Math.min(firstData, from + MAX_HEADER_ROWS);
  const headerRows = repeatGroups(rows.slice(from, until));
  const header = rows[0]!.map((_, c) =>
    [...new Set(headerRows.map((row) => row[c]!))].filter(Boolean).join(" "),
  );
  return { title: hasTitle ? filled(rows[0]!)[0] : undefined, header, rows: rows.slice(until) };
}

function splitRows(header: string[], rows: string[][]) {
  const parts: string[][][] = [];
  let length = 0;
  for (const row of rows) {
    const size = rowText(header, row).length;
    if (parts.length === 0 || length + size > TARGET) {
      parts.push([]);
      length = 0;
    }
    parts.at(-1)!.push(row);
    length += size;
  }
  return parts;
}

/** Cuts a very long paragraph at the ends of sentences. */
function splitText(text: string) {
  if (text.length <= TARGET) return [text];
  const parts: string[] = [];
  let rest = text;
  while (rest.length > TARGET) {
    const slice = rest.slice(0, TARGET);
    const sentence = Math.max(slice.lastIndexOf(". "), slice.lastIndexOf("? "), slice.lastIndexOf("! ")) + 1;
    const cut = sentence > TARGET / 3 ? sentence : slice.lastIndexOf(" ") > 0 ? slice.lastIndexOf(" ") : TARGET;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  return rest ? [...parts, rest] : parts;
}

/**
 * A sentence that runs over the end of a page belongs to the page it starts on.
 * In two halves, neither would say who or what it is about.
 */
export function joinSentences(pages: PageBlocks[]): PageBlocks[] {
  const result = pages.map((page) => ({ ...page, blocks: [...page.blocks] }));
  for (const [p, page] of result.entries()) {
    const before = result[p - 1]?.blocks;
    const [rest] = page.blocks;
    if (!before || page.number !== result[p - 1]!.number + 1 || rest?.type !== "paragraph") continue;
    // Footnotes stand below the text, so look above them.
    const last = before.findLastIndex((b) => b.type !== "paragraph" || !/^\d{1,3} \p{Lu}/u.test(b.text));
    const open = before[last];
    if (open?.type !== "paragraph" || open.text.length < 60 || /[.!?:;]["”’)\]\d]*$/.test(open.text)) continue;
    const end = /^.{1,600}?[.!?]["”’)]*(?=\s+["“(]?\p{Lu}|$)/su.exec(rest.text)?.[0];
    if (!end || /^[•–\d(]/.test(end)) continue;
    const isSplitWord = /[a-z]-$/.test(open.text);
    const text = isSplitWord
      ? (/^[a-z]/.test(end) ? open.text.slice(0, -1) : open.text) + end
      : `${open.text} ${end}`;
    before[last] = { ...open, text };
    const remaining = rest.text.slice(end.length).trim();
    page.blocks.splice(0, 1, ...(remaining ? [{ ...rest, text: remaining }] : []));
  }
  return result;
}

/** Drops lines such as "Page 4 of 80" that repeat at the top or bottom of most pages. */
export function withoutRunningHeaders<T extends PageBlocks>(pages: T[]): T[] {
  if (pages.length < 4) return pages;
  const key = (block: Block) =>
    block.type !== "table" && block.text.length < 200 ? block.text.replace(/\d+/g, "#").toLowerCase() : undefined;
  const isEdge = (blocks: Block[], i: number) => i < 2 || i >= blocks.length - 2;

  const counts = new Map<string, number>();
  for (const { blocks } of pages) {
    const keys = new Set(blocks.filter((_, i) => isEdge(blocks, i)).map(key));
    for (const k of keys) if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  // Left and right pages often have different headers, so half the pages is too strict.
  const limit = Math.max(3, pages.length * 0.4);
  return pages.map((page) => ({
    ...page,
    blocks: page.blocks.filter((block, i) => !(isEdge(page.blocks, i) && (counts.get(key(block) ?? "") ?? 0) >= limit)),
  }));
}
