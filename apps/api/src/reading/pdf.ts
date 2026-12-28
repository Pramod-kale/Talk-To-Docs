import { createRequire } from "node:module";
import path from "node:path";
import { createCanvas } from "@napi-rs/canvas";
import { getDocument, OPS, PasswordException, Util, type PDFPageProxy } from "pdfjs-dist/legacy/build/pdf.mjs";
import { UnreadableError } from "./errors.js";
import type { TextItem } from "./layout.js";
import { pageBlocks, type Rule } from "./ruled-tables.js";
import type { ReadPage } from "./blocks.js";

const assets = path.dirname(createRequire(import.meta.url).resolve("pdfjs-dist/package.json"));

export async function openPdf(data: Uint8Array) {
  try {
    return await getDocument({
      data,
      cMapUrl: `${assets}/cmaps/`,
      cMapPacked: true,
      standardFontDataUrl: `${assets}/standard_fonts/`,
      wasmUrl: `${assets}/wasm/`,
      useSystemFonts: false,
      verbosity: 0,
    }).promise;
  } catch (error) {
    throw new UnreadableError(
      error instanceof PasswordException
        ? "This PDF is locked with a password. Upload a copy without one."
        : "This PDF is damaged, so it could not be opened.",
    );
  }
}

/** Reads a page from its text. If the page is a scan, also returns a picture for a model to read. */
export async function readPdfPage(page: PDFPageProxy): Promise<{ page: ReadPage; picture?: Buffer }> {
  const { items, width } = await pageText(page);
  const { rules, pictureShare } = await pageDrawings(page);
  const read: ReadPage = { number: page.pageNumber, source: "text", blocks: pageBlocks(items, rules, width) };
  return needsPicture(items, pictureShare) ? { page: read, picture: await renderPage(page) } : { page: read };
}

function needsPicture(items: TextItem[], pictureShare: number) {
  const text = items.map((i) => i.text).join("");
  // Some files don't say which letters their shapes stand for.
  const unknown = text.match(/[\uFFFD\uE000-\uF8FF\u0000-\u0008]/g)?.length ?? 0;
  if (text.length > 0 && unknown > text.length * 0.2) return true;
  return (text.length < 20 && pictureShare > 0.05) || (text.length < 200 && pictureShare > 0.5);
}

const PICTURE_SIDE = 1600;

async function renderPage(page: PDFPageProxy) {
  const { width, height } = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: PICTURE_SIDE / Math.max(width, height) });
  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  await page.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport }).promise;
  return canvas.encode("jpeg", 85);
}

export async function pageText(page: PDFPageProxy) {
  const viewport = page.getViewport({ scale: 1 });
  const content = await page.getTextContent();
  const items: TextItem[] = [];
  for (const item of content.items) {
    if (!("str" in item) || !item.str.trim()) continue;
    const [a, b, c, d, x, y] = Util.transform(viewport.transform, item.transform) as number[];
    // Text set at an angle is nearly always a watermark or a margin note.
    if (Math.abs(b!) > Math.abs(a!) * 0.2) continue;
    const size = Math.hypot(c!, d!) || item.height;
    items.push(...withoutLeaders({ text: item.str, x: x!, y: y!, width: item.width, size }));
  }
  return { items, width: viewport.width, height: viewport.height };
}

/** Rows of dots that lead the eye to the next column are a gap, not text. */
function withoutLeaders(item: TextItem): TextItem[] {
  const parts = [...item.text.matchAll(/(?:(?!\s*\.{4,}|\s*(?:\. ){3,}|\s+\.{2,}\s*$).)+/g)].filter((m) => /[^\s.]/.test(m[0]));
  if (parts.length === 1 && parts[0]![0].length === item.text.length) return [item];
  if (parts.length === 0 && !/^[\s.]+$/.test(item.text)) return [item];
  const perCharacter = item.width / item.text.length;
  return parts.map((m) => ({
    ...item,
    text: m[0].replace(/^[\s.]+/, ""),
    x: item.x + m.index * perCharacter,
    width: m[0].length * perCharacter,
  }));
}

const PICTURES = new Set<number>([
  OPS.paintImageXObject,
  OPS.paintInlineImageXObject,
  OPS.paintImageMaskXObject,
]);

/**
 * Straight lines drawn on the page, including thin filled boxes used as lines,
 * and how much of the page is covered by pictures.
 */
export async function pageDrawings(page: PDFPageProxy) {
  const { fnArray, argsArray } = await page.getOperatorList();
  const rules: Rule[] = [];
  const stack: number[][] = [];
  const { transform, width, height } = page.getViewport({ scale: 1 });
  let matrix = transform as number[];
  let pictureArea = 0;

  const add = (ax: number, ay: number, bx: number, by: number) => {
    const at = (x: number, y: number) => [
      matrix[0]! * x + matrix[2]! * y + matrix[4]!,
      matrix[1]! * x + matrix[3]! * y + matrix[5]!,
    ];
    const [x0, y0] = at(ax, ay) as [number, number];
    const [x1, y1] = at(bx, by) as [number, number];
    const [w, h] = [Math.abs(x1 - x0), Math.abs(y1 - y0)];
    const [left, top] = [Math.min(x0, x1), Math.min(y0, y1)];
    // Shorter lines are borders of small shapes, not of cells.
    if (h < 1 && w > 6) rules.push({ x0: left, y0: top, x1: left + w, y1: top });
    else if (w < 1 && h > 6) rules.push({ x0: left, y0: top, x1: left, y1: top + h });
  };

  for (let i = 0; i < fnArray.length; i++) {
    const args = argsArray[i];
    if (fnArray[i] === OPS.save) stack.push(matrix);
    else if (fnArray[i] === OPS.restore) matrix = stack.pop() ?? matrix;
    else if (fnArray[i] === OPS.transform) matrix = Util.transform(matrix, args) as number[];
    else if (fnArray[i] === OPS.paintFormXObjectBegin) {
      stack.push(matrix);
      if (args[0]) matrix = Util.transform(matrix, args[0]) as number[];
    } else if (fnArray[i] === OPS.paintFormXObjectEnd) matrix = stack.pop() ?? matrix;
    else if (fnArray[i] === OPS.constructPath && args[0] !== OPS.endPath) {
      for (const path of args[1] as (ArrayLike<number> | null)[]) if (path) readPath(path, add);
    }
    else if (PICTURES.has(fnArray[i]!)) {
      // A picture always fills a square of side 1 in its own coordinates.
      pictureArea += Math.abs(matrix[0]! * matrix[3]! - matrix[1]! * matrix[2]!);
    }
  }
  return { rules, pictureShare: Math.min(1, pictureArea / (width * height)) };
}

/** pdf.js packs a path as numbers: 0 move, 1 line, 2 cubic, 3 quadratic curve, 4 close. */
function readPath(d: ArrayLike<number>, line: (ax: number, ay: number, bx: number, by: number) => void) {
  let [x, y, startX, startY] = [0, 0, 0, 0];
  for (let i = 0; i < d.length; ) {
    const op = d[i++];
    if (op === 0) [x, y, startX, startY] = [d[i]!, d[i + 1]!, d[i]!, d[i + 1]!];
    else if (op === 1) {
      line(x, y, d[i]!, d[i + 1]!);
      [x, y] = [d[i]!, d[i + 1]!];
    } else if (op === 2) [x, y] = [d[i + 4]!, d[i + 5]!];
    else if (op === 3) [x, y] = [d[i + 2]!, d[i + 3]!];
    else {
      line(x, y, startX, startY);
      [x, y] = [startX, startY];
    }
    i += op === 0 || op === 1 ? 2 : op === 2 ? 6 : op === 3 ? 4 : 0;
  }
}
