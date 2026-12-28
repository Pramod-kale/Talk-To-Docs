import type { Block } from "./blocks.js";
import { commonSize, isTabular, layoutBlocks, tableBlock, toLines, type TextItem } from "./layout.js";
import { isNumeric } from "./passages.js";

/** A straight line drawn on the page: horizontal if y0 equals y1, else vertical. */
export interface Rule {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface Grid {
  xs: number[];
  ys: number[];
  horizontal: Rule[];
  vertical: Rule[];
}

/** Lines this close touch each other. */
const TOUCH = 3;
/** Lines closer than this are one border: nothing fits between them. */
const SNAP = 5;
/** A column narrower than this is suspect. */
const NARROW = 12;

/**
 * Reads tables that have drawn borders by their borders, which keeps wrapped
 * and merged cells together, and the rest of the page by text position.
 */
export function pageBlocks(items: TextItem[], rules: Rule[], pageWidth: number): Block[] {
  const tables = findGrids(rules)
    .map((grid) => ({ grid, inside: items.filter((i) => isInside(i, grid)) }))
    .map((t) => ({ ...t, rows: readGrid(t.grid, t.inside) }))
    .filter((t) => t.rows !== undefined)
    .sort((a, b) => a.grid.ys[0]! - b.grid.ys[0]!);

  const bodySize = commonSize(items);
  const between = (list: TextItem[]) => bands(list, rules, pageWidth).flatMap((band) =>
      band.tabular ? [tableBlock(band.items)] : layoutBlocks(band.items, pageWidth, bodySize),
    );
  const blocks: Block[] = [];
  const taken = new Set(tables.flatMap((t) => t.inside));
  let rest = items.filter((i) => !taken.has(i));
  for (const { grid, rows } of tables) {
    blocks.push(...between(rest.filter((i) => i.y < grid.ys[0]!)));
    rest = rest.filter((i) => i.y >= grid.ys[0]!);
    blocks.push({ type: "table", rows: rows! });
  }
  blocks.push(...between(rest));
  return blocks;
}

/**
 * Cuts the page at lines drawn across its full width. A table that only has
 * such lines can sit in the middle of a page of newspaper columns.
 */
function bands(items: TextItem[], rules: Rule[], pageWidth: number) {
  const left = Math.min(...items.map((i) => i.x));
  const right = Math.max(...items.map((i) => i.x + i.width));
  const cuts = snap(rules.filter((r) => r.y0 === r.y1 && r.x1 - r.x0 > 0.8 * (right - left)).map((r) => r.y0));
  const result: { items: TextItem[]; tabular: boolean; framed: boolean }[] = [];
  [...cuts, Infinity].forEach((cut, i) => {
    const inside = items.filter((item) => item.y > (cuts[i - 1] ?? -Infinity) && item.y <= cut);
    if (inside.length === 0) return;
    const tabular = i > 0 && cut !== Infinity && isTabular(inside, pageWidth);
    const last = result.at(-1);
    const afterHeader = last?.framed && isHeaderRow(last.items) && startsWithRows(inside, pageWidth);
    // The header row and the body of one table.
    if (last && ((tabular && last.tabular) || afterHeader)) {
      last.items.push(...inside);
      last.tabular = tabular;
    }
    else result.push({ items: inside, tabular, framed: i > 0 });
  });
  return result;
}

/** A few lines, some of them wrapped cells, with a line drawn above and below. */
function isHeaderRow(items: TextItem[]) {
  const lines = toLines(items);
  return lines.length <= 5 && lines.some((l) => l.cells.length >= 3);
}

function startsWithRows(items: TextItem[], pageWidth: number) {
  const until = toLines(items)[3]?.y ?? Infinity;
  return isTabular(items.filter((i) => i.y < until - 1), pageWidth);
}

/** Groups lines that touch each other, and keeps the groups that form a grid. */
function findGrids(rules: Rule[]): Grid[] {
  const groups: { rules: Rule[] }[] = [];
  for (const rule of rules) {
    const touching = groups.filter(({ rules: others }) => others.some((o) => touch(o, rule)));
    const merged = { rules: [rule] };
    for (const group of touching) {
      merged.rules.push(...group.rules);
      groups.splice(groups.indexOf(group), 1);
    }
    groups.push(merged);
  }
  return groups.flatMap(({ rules }) => {
    const horizontal = rules.filter((r) => r.y0 === r.y1);
    const vertical = rules.filter((r) => r.y0 !== r.y1);
    const xs = snap(vertical.map((r) => r.x0));
    const ys = snap(horizontal.map((r) => r.y0));
    // At least two columns and two rows. A plain box around text is not a table.
    return xs.length >= 3 && ys.length >= 3 ? [{ xs, ys, horizontal, vertical }] : [];
  });
}

const touch = (a: Rule, b: Rule) =>
  a.x0 <= b.x1 + TOUCH && b.x0 <= a.x1 + TOUCH && a.y0 <= b.y1 + TOUCH && b.y0 <= a.y1 + TOUCH;

function snap(values: number[], distance = SNAP) {
  const result: number[] = [];
  for (const v of [...values].sort((a, b) => a - b)) {
    if (result.length === 0 || v - result.at(-1)! > distance) result.push(v);
  }
  return result;
}

// Text is placed by its baseline, so its middle is a little above y.
const middle = (i: TextItem) => ({ x: i.x + i.width / 2, y: i.y - i.size * 0.3 });

function isInside(item: TextItem, { xs, ys }: Grid) {
  const { x, y } = middle(item);
  return x > xs[0]! && x < xs.at(-1)! && y > ys[0]! && y < ys.at(-1)!;
}

const intervalOf = (value: number, edges: number[]) => {
  const i = edges.findIndex((edge) => edge > value);
  return i === -1 ? edges.length - 2 : Math.max(0, i - 1);
};

function readGrid(grid: Grid, items: TextItem[]): string[][] | undefined {
  const { xs, ys, horizontal, vertical } = grid;
  const height = ys.length - 1;
  const width = xs.length - 1;
  const id = (r: number, c: number) => r * width + c;
  const parent = Array.from({ length: height * width }, (_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i]!)));
  // The smaller index wins, so a merged cell is named after its top-left corner.
  const join = (a: number, b: number) => {
    const [low, high] = [root(a), root(b)].sort((m, n) => m - n) as [number, number];
    parent[high] = low;
  };

  // Neighbouring squares with no line drawn between them are one merged cell.
  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      const x = (xs[c]! + xs[c + 1]!) / 2;
      const y = (ys[r]! + ys[r + 1]!) / 2;
      const below = horizontal.some((h) => Math.abs(h.y0 - ys[r + 1]!) <= SNAP && h.x0 <= x && h.x1 >= x);
      const right = vertical.some((v) => Math.abs(v.x0 - xs[c + 1]!) <= SNAP && v.y0 <= y && v.y1 >= y);
      if (r + 1 < height && !below) join(id(r, c), id(r + 1, c));
      if (c + 1 < width && !right) join(id(r, c), id(r, c + 1));
    }
  }

  const cellOf = parent.map((_, i) => root(i));
  const contents = new Map<number, TextItem[]>();
  for (const item of items) {
    const { x, y } = middle(item);
    const cell = cellOf[id(intervalOf(y, ys), intervalOf(x, xs))]!;
    contents.set(cell, [...(contents.get(cell) ?? []), item]);
  }
  if (contents.size < 4) return undefined;

  // Text that fills a cell with many separate columns means the borders frame
  // the table but don't divide it. Reading by text position does better then.
  separateColumns(contents, cellOf, xs);
  const cellLines = new Map([...contents].map(([cell, list]) => [cell, toLines(list)]));
  const looksUndivided = [...cellLines.values()].some(
    (lines) => lines.filter((l) => l.cells.length >= 3).length >= 3,
  );
  if (looksUndivided) return undefined;

  const rows: { cells: number[]; texts: string[] }[] = [];
  for (let r = 0; r < height; r++) {
    const cells = cellOf.slice(id(r, 0), id(r + 1, 0));
    for (const texts of splitRow(cells, cellLines, r, width)) {
      const last = rows.at(-1);
      if (last && isSameRow(last, { cells, texts })) last.texts = last.texts.map((text, c) => text || texts[c]!);
      else if (texts.some(Boolean)) rows.push({ cells, texts });
    }
  }
  return joinNarrowColumns(repeatGroupHeaders(rows), xs);
}

/**
 * A header merged over several columns, such as "Capital" above "Health" and
 * "Welfare", repeats above each of them. Otherwise a column would not say which
 * group it belongs to, and two groups often have columns with the same names.
 */
function repeatGroupHeaders(rows: { cells: number[]; texts: string[] }[]) {
  const firstData = rows.findIndex((row) => row.texts.some(isNumeric));
  return rows.map(({ cells, texts }, r) => {
    const below = rows[r + 1];
    if (r >= firstData - 1 || !below || texts.filter(Boolean).length < 2) return texts;
    return texts.map((text, c) => {
      const isSpanned = below.texts[c] && below.cells[c] !== cells[c];
      return text || (isSpanned ? texts[cells.indexOf(cells[c]!)]! : "");
    });
  });
}

/** Double borders leave narrow columns, and text can sit on either side of them. */
function joinNarrowColumns(rows: string[][], xs: number[]) {
  let columns = xs.slice(1).map((x, c) => ({ width: x - xs[c]!, texts: rows.map((row) => row[c]!) }));
  columns = columns.filter((column) => column.texts.some(Boolean));
  for (let c = 0; c + 1 < columns.length; ) {
    const [a, b] = [columns[c]!, columns[c + 1]!];
    const joinable = Math.min(a.width, b.width) < NARROW && !a.texts.some((text, r) => text && b.texts[r] && text !== b.texts[r]);
    if (!joinable) c++;
    else columns.splice(c, 2, { width: a.width + b.width, texts: a.texts.map((text, r) => text || b.texts[r]!) });
  }
  return rows.map((_, r) => columns.map((column) => column.texts[r]!));
}

/**
 * Some tables leave out the lines between columns in a header or a single row.
 * If the text in such a merged cell sits in separate columns, split it there.
 */
function separateColumns(contents: Map<number, TextItem[]>, cellOf: number[], xs: number[]) {
  const width = xs.length - 1;
  for (const [cell, items] of [...contents]) {
    // A merged cell is named after its top-left square, so this is its left column.
    const first = cell % width;
    if (first + 1 >= width || cellOf[cell + 1] !== cell) continue;
    const pieces = toLines(items, 0.6).map((l) =>
      l.cells.map((c) => ({ ...c, column: intervalOf((c.x0 + c.x1) / 2, xs) })),
    );
    const separate = pieces.some(
      (line) => line.length >= 2 && new Set(line.map((p) => p.column)).size === line.length,
    );
    const fits = pieces.flat().filter((p) => p.x0 > xs[p.column]! - SNAP && p.x1 < xs[p.column + 1]! + SNAP);
    if (!separate || fits.length < pieces.flat().length * 0.8) continue;
    cellOf.forEach((c, i) => c === cell && (cellOf[i] = cell - first + (i % width)));
    contents.delete(cell);
    for (const item of items) {
      const piece = pieces.flat().find((p) => item.x > p.x0 - 0.1 && item.x + item.width < p.x1 + 0.1);
      const target = cell - first + (piece?.column ?? first);
      contents.set(target, [...(contents.get(target) ?? []), item]);
    }
  }
}

/** Borders at slightly different heights cut one row into several that share most cells. */
function isSameRow(a: { cells: number[]; texts: string[] }, b: { cells: number[]; texts: string[] }) {
  const filled = a.texts.map((text, c) => c).filter((c) => a.texts[c] && b.texts[c]);
  const shared = filled.filter((c) => a.cells[c] === b.cells[c] && a.texts[c] === b.texts[c]);
  const count = (texts: string[]) => texts.filter(Boolean).length;
  return filled.length === shared.length && shared.length * 2 >= Math.max(1, count(a.texts), count(b.texts));
}

/**
 * Text for one row of the grid. If the table draws lines between columns only,
 * one grid row holds many table rows, and each line of text is its own row.
 */
function splitRow(
  cells: number[],
  lines: Map<number, ReturnType<typeof toLines>>,
  r: number,
  width: number,
): string[][] {
  const lineText = (l: ReturnType<typeof toLines>[number]) => l.cells.map((c) => c.text).join(" ");
  const starts = cells.map((cell, c) => cells.indexOf(cell) === c);
  const own = cells.map((cell, c) => (starts[c] ? (lines.get(cell) ?? []) : []));
  const filled = own.filter((l) => l.length > 0);

  const baselines = snap(filled.flat().map((l) => l.y), TOUCH);
  const matching = filled.filter((l) => l.length >= 3 && l.length >= baselines.length * 0.8);
  const startsHere = cells.every((cell) => Math.floor(cell / width) === r);
  // Two columns of codes, dates or amounts also show that each line is a row.
  const values = filled.filter(
    (l) =>
      l.length >= 3 && l.length >= baselines.length * 0.4 &&
      l.filter((line) => /^\S*\d\S*(?: \S+)?$/.test(lineText(line))).length >= l.length * 0.8,
  );
  const manyRows = matching.length >= Math.max(2, filled.length * 0.6) || values.length >= 2;
  if (startsHere && baselines.length >= 3 && manyRows) {
    return baselines.map((y) =>
      own.map((list) => list.filter((l) => Math.abs(l.y - y) <= TOUCH).map(lineText).join(" ")),
    );
  }
  // A cell merged over several rows repeats its text in each, so that every row
  // makes sense when it is read alone.
  return [own.map((list) => list.map(lineText).join(" "))];
}
