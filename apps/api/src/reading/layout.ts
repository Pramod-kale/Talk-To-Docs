import type { Block } from "./blocks.js";

/** A run of text with its place on the page. y grows downwards. */
export interface TextItem {
  text: string;
  x: number;
  y: number;
  width: number;
  size: number;
}

interface Cell {
  text: string;
  x0: number;
  x1: number;
}

interface Line {
  y: number;
  size: number;
  items: TextItem[];
  cells: Cell[];
}

const LIST_MARKER = /^(?:[•▪◦‣–-]|\(?[\da-z]{1,3}[.)]|\d+(?:\.\d+)+)$/i;

type Column = [start: number, end: number];

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/**
 * Rebuilds headings, paragraphs and tables from where the text sits on the page.
 * The characters come from the file itself, so a number is never misread; what
 * can go wrong is which column it lands in.
 */
export function layoutBlocks(items: TextItem[], pageWidth: number, bodySize = commonSize(items)): Block[] {
  const lines = toLines(items);
  if (lines.length === 0) return [];

  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const end = multiCellRun(lines, i);
    if (end - i >= 2) {
      const region = lines.slice(i, end);
      if (isProseColumns(region, pageWidth)) blocks.push(...proseColumns(region, bodySize));
      else {
        const above = lines[i - 1];
        const last = blocks.at(-1);
        if (above && isSameRow(above, region[0]!) && last?.type === "paragraph" && last.text === above.cells[0]?.text) {
          blocks.pop();
          region.unshift(above);
        }
        blocks.push(tableFrom(region));
      }
      i = end;
    } else {
      let stop = i + 1;
      while (stop < lines.length && multiCellRun(lines, stop) - stop < 2) stop++;
      blocks.push(...prose(lines.slice(i, stop), bodySize));
      i = stop;
    }
  }
  return blocks;
}

/** `wordGap` is the widest gap, relative to the text size, still inside one cell. */
export function toLines(items: TextItem[], wordGap = 1): Line[] {
  const rows: { y: number; size: number; items: TextItem[] }[] = [];
  for (const item of [...items].sort((a, b) => a.y - b.y)) {
    const row = rows.at(-1);
    // A footnote mark sits higher than its line, and is the first to come up.
    const isMark = row?.items.every((i) => /^\d{1,3}$/.test(i.text.trim()) && i.size < item.size * 0.8);
    if (row && isMark && item.y - row.y < 0.6 * item.size) {
      row.items.push(item);
      Object.assign(row, { y: item.y, size: item.size });
    } else if (row && Math.abs(item.y - row.y) < 0.45 * Math.min(item.size, row.size)) row.items.push(item);
    else rows.push({ y: item.y, size: item.size, items: [item] });
  }
  return rows.map(({ y, items }) => ({
    y,
    items,
    size: median(items.map((i) => i.size)),
    cells: toCells(items, wordGap),
  }));
}

function toCells(items: TextItem[], wordGap: number): Cell[] {
  const cells: Cell[] = [];
  for (const item of [...items].sort((a, b) => a.x - b.x)) {
    const last = cells.at(-1);
    const gap = last ? item.x - last.x1 : Infinity;
    if (last && gap < item.size * wordGap) {
      last.text += (gap > 0.12 * item.size && !last.text.endsWith(" ") ? " " : "") + item.text;
      last.x1 = Math.max(last.x1, item.x + item.width);
    } else {
      cells.push({ text: item.text, x0: item.x, x1: item.x + item.width });
    }
  }
  const [first, second, ...others] = cells
    .map((c) => ({ ...c, text: c.text.replace(/\s+/g, " ").trim() }))
    .filter((c) => c.text);
  if (!first) return [];
  if (!second) return [first];
  // "2.1    Savings" is a numbered heading or a list item, not two columns.
  if (others.length === 0 && LIST_MARKER.test(first.text)) {
    return [{ text: `${first.text} ${second.text}`, x0: first.x0, x1: second.x1 }];
  }
  return [first, second, ...others];
}

/**
 * The size of the body text. Anything larger is a heading. This is the largest
 * size with a real share of the characters, since long footnotes can outweigh the body.
 */
export function commonSize(items: TextItem[]) {
  const counts = new Map<number, number>();
  for (const item of items) {
    const size = Math.round(item.size * 2) / 2;
    counts.set(size, (counts.get(size) ?? 0) + item.text.length);
  }
  const most = Math.max(0, ...counts.values());
  return Math.max(0, ...[...counts].filter(([, count]) => count >= most * 0.5).map(([size]) => size));
}

/** End of the run of lines from `start` that look like rows with several cells. */
function multiCellRun(lines: Line[], start: number) {
  if (lines[start]!.cells.length < 2) return start;
  let end = start + 1;
  let lastFull = end;
  while (end < lines.length) {
    const line = lines[end]!;
    const gap = line.y - lines[end - 1]!.y;
    if (gap > 3.5 * line.size) break;
    if (line.cells.length >= 2) {
      end++;
      lastFull = end;
    } else if (end - lastFull < 3) {
      // A single cell between rows is often a wrapped cell or a group label.
      end++;
    } else break;
  }
  return lastFull;
}

/** Whether most of these lines are rows of short cells rather than running text. */
export function isTabular(items: TextItem[], pageWidth: number) {
  const lines = toLines(items);
  const multi = lines.filter((l) => l.cells.length >= 2);
  return multi.length > 0 && multi.length * 2 >= lines.length && !isProseColumns(lines, pageWidth);
}

const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

/** Newspaper-style columns: wide cells of running text, not short table cells. */
function isProseColumns(region: Line[], pageWidth: number) {
  const full = region.filter((l) => l.cells.length >= 2);
  const widths = full.flatMap((l) => l.cells.map((c) => c.x1 - c.x0));
  const perLine = average(full.map((l) => l.cells.length));
  return region.length >= 4 && perLine < 3.5 && median(widths) > (0.62 * pageWidth) / Math.round(perLine + 0.5);
}

function proseColumns(region: Line[], bodySize: number): Block[] {
  const columns = findColumns(region);
  const items = region.flatMap((l) => l.items);
  return columns.flatMap((_, c) => {
    // Lines are put together again for each column, because a footnote in one
    // column can sit at the height of a body line in the next.
    const inside = items.filter((i) => columnOf({ x0: i.x, x1: i.x + i.width }, columns) === c);
    return prose(toLines(inside), bodySize);
  });
}

/** Column positions, taken from the rows that have the most cells. */
function findColumns(region: Line[]): Column[] {
  const most = Math.max(...region.map((l) => l.cells.length));
  const columns: Column[] = [];
  const add = (cell: Cell) => {
    const hits = columns.filter(([a, b]) => cell.x0 < b && cell.x1 > a);
    if (hits.length > 1) return; // Spans several columns, such as a group header.
    if (hits[0]) {
      hits[0][0] = Math.min(hits[0][0], cell.x0);
      hits[0][1] = Math.max(hits[0][1], cell.x1);
    } else columns.push([cell.x0, cell.x1]);
  };
  for (let n = most; n >= 2; n--) {
    for (const line of region) if (line.cells.length === n) line.cells.forEach(add);
  }
  return columns.sort((a, b) => a[0] - b[0]);
}

function columnOf(cell: Pick<Cell, "x0" | "x1">, columns: Column[]) {
  let best = 0;
  let bestScore = -Infinity;
  columns.forEach(([a, b], i) => {
    const overlap = Math.min(cell.x1, b) - Math.max(cell.x0, a);
    if (overlap > bestScore + 0.01) [best, bestScore] = [i, overlap];
  });
  return best;
}

/**
 * Lines this close can't be two rows. It happens when a cell with two lines is
 * centred beside cells with one: "Cost on U.S." sits half a line above "Action"
 * and "operators" half a line below it.
 */
const isSameRow = (a: Line, b: Line) => b.y - a.y < 0.7 * Math.min(a.size, b.size);

/** Reads all of the text as one table. */
export const tableBlock = (items: TextItem[]) => tableFrom(toLines(items));

function tableFrom(region: Line[]): Block {
  const columns = findColumns(region);
  const rows: string[][] = [];
  let previous: Line | undefined;
  const pitch = median(region.slice(1).map((l, i) => l.y - region[i]!.y));
  for (const line of region) {
    const row = columns.map(() => "");
    for (const cell of line.cells) {
      const c = columnOf(cell, columns);
      row[c] = row[c] ? `${row[c]} ${cell.text}` : cell.text;
    }
    const last = rows.at(-1);
    const wrapped =
      last && previous && line.cells.length < columns.length && !row[0] && line.y - previous.y <= pitch * 1.05 &&
      row.every((text, c) => !text || (last[c] && !/\d/.test(text)));
    if (last && (wrapped || (previous && isSameRow(previous, line)))) {
      row.forEach((text, c) => text && (last[c] = `${last[c]} ${text}`.trim()));
    } else rows.push(row);
    previous = line;
  }
  const [only, ...others] = rows;
  if (only && others.length === 0) return { type: "paragraph", text: only.filter(Boolean).join(" ") };
  return { type: "table", rows: joinHeaders(rows) };
}

/**
 * A centred header above right-aligned numbers can end up as a column of its
 * own. Join two neighbours when one only has text above where the other starts.
 */
function joinHeaders(rows: string[][]) {
  const filled = (c: number) => rows.flatMap((row, r) => (row[c] ? [r] : []));
  for (let c = 0; c + 1 < rows[0]!.length; ) {
    const [a, b] = [filled(c), filled(c + 1)];
    const [above, below] = a[0]! < b[0]! ? [a, b] : [b, a];
    if (above.at(-1)! < below[0]! && below.length >= 2) {
      rows = rows.map((row) => [...row.slice(0, c), row[c]! || row[c + 1]!, ...row.slice(c + 2)]);
    } else c++;
  }
  return rows;
}

function prose(lines: Line[], bodySize: number): Block[] {
  const blocks: Exclude<Block, { type: "table" }>[] = [];
  const pitch = median(lines.slice(1).map((l, i) => l.y - lines[i]!.y).filter((g) => g > 0)) || bodySize * 1.2;
  let previous: Line | undefined;
  for (const line of lines) {
    const text = line.cells.map((c) => c.text).join(" ");
    const type: "heading" | "paragraph" = line.size > bodySize * 1.15 && text.length < 200 ? "heading" : "paragraph";
    const last = blocks.at(-1);
    const gap = previous ? line.y - previous.y : Infinity;
    const sameBlock =
      last && last.type === type && previous && gap < Math.min(pitch, line.size * 1.8) * 1.35 &&
      Math.abs(line.size - previous.size) < 0.6;
    if (sameBlock) {
      // Join a word split over two lines.
      last.text = /[a-z]-$/.test(last.text) && /^[a-z]/.test(text) ? last.text.slice(0, -1) + text : `${last.text} ${text}`;
    } else blocks.push({ type, text });
    previous = line;
  }
  return blocks;
}
