import mammoth from "mammoth";
import { type HTMLElement, parse } from "node-html-parser";
import type { Block } from "./blocks.js";
import { UnreadableError } from "./errors.js";

export async function docxBlocks(data: Buffer): Promise<Block[]> {
  const { value: html } = await mammoth
    .convertToHtml(
      { buffer: data },
      { convertImage: mammoth.images.imgElement(async () => ({ src: "" })), externalFileAccess: false },
    )
    .catch(() => {
      throw new UnreadableError("This Word file is damaged, so it could not be opened.");
    });
  return parse(html).childNodes.flatMap((node) => elementBlocks(node as HTMLElement));
}

const textOf = (element: HTMLElement) => {
  // Keep words apart when they sit in separate paragraphs of one cell.
  element.querySelectorAll("p, li, br").forEach((e) => e.insertAdjacentHTML("afterend", " "));
  return element.text.replace(/\s+/g, " ").trim();
};

function elementBlocks(element: HTMLElement): Block[] {
  const tag = element.tagName?.toLowerCase();
  if (!tag) return [];
  if (tag === "table") return [{ type: "table", rows: tableRows(element) }].filter((t) => t.rows.length) as Block[];
  if (tag === "ul" || tag === "ol") {
    return element.querySelectorAll(":scope > li").flatMap((li) => {
      const nested = li.querySelectorAll(":scope > ul, :scope > ol");
      nested.forEach((list) => list.remove());
      return [...paragraph(textOf(li)), ...nested.flatMap(elementBlocks)];
    });
  }
  const text = textOf(element);
  return /^h[1-6]$/.test(tag) && text ? [{ type: "heading", text }] : paragraph(text);
}

const paragraph = (text: string): Block[] => (text ? [{ type: "paragraph", text }] : []);

/** Copies merged cells into every row they cover, so each row makes sense alone. */
function tableRows(table: HTMLElement): string[][] {
  const rows: string[][] = [];
  const carried: { left: number; text: string }[] = [];
  for (const tr of table.querySelectorAll("tr").filter((r) => r.closest("table") === table)) {
    const row: string[] = [];
    const takeCarried = () => {
      while ((carried[row.length]?.left ?? 0) > 0) {
        const from = carried[row.length]!;
        from.left--;
        row.push(from.text);
      }
    };
    for (const cell of tr.querySelectorAll(":scope > td, :scope > th")) {
      takeCarried();
      const span = (name: string) => Math.min(Math.max(Number(cell.getAttribute(name)) || 1, 1), 1000);
      const [text, below] = [textOf(cell), span("rowspan") - 1];
      for (let i = 0; i < span("colspan"); i++) {
        if (below) carried[row.length] = { left: below, text: i === 0 ? text : "" };
        row.push(i === 0 ? text : "");
      }
    }
    takeCarried();
    if (row.some(Boolean)) rows.push(row);
  }
  const width = Math.max(0, ...rows.map((r) => r.length));
  return rows.map((r) => [...r, ...Array<string>(width - r.length).fill("")]);
}
