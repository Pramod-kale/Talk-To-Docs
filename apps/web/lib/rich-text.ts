import type { Mark } from "./conversations";

export interface RichText {
  text: string;
  marks: Mark[];
}

const isBold = (el: HTMLElement) =>
  /^(B|STRONG)$/.test(el.nodeName) || Number(el.style.fontWeight) >= 600 || el.style.fontWeight === "bold";
const isItalic = (el: HTMLElement) => /^(I|EM)$/.test(el.nodeName) || el.style.fontStyle === "italic";

/** Reads what is in the editor as plain text, with the bold and italic parts beside it. Lists become "- " and "1. ". */
export function readEditor(root: HTMLElement): RichText {
  let text = "";
  const marks: Mark[] = [];

  const newLine = () => {
    if (text && !text.endsWith("\n")) text += "\n";
  };
  const mark = (style: Mark["style"], start: number) => {
    const last = marks.findLast((m) => m.style === style);
    if (last?.end === start) last.end = text.length;
    else marks.push({ start, end: text.length, style });
  };
  const read = (node: Node, bold: boolean, italic: boolean) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const start = text.length;
      text += node.textContent!.replaceAll("\u00a0", " ");
      if (bold && text.length > start) mark("bold", start);
      if (italic && text.length > start) mark("italic", start);
      return;
    }
    if (!(node instanceof HTMLElement)) return;
    if (node.nodeName === "BR") {
      text += "\n";
      return;
    }
    const isBlock = /^(DIV|P|UL|OL|LI)$/.test(node.nodeName);
    if (isBlock) newLine();
    if (node.nodeName === "LI") {
      const list = node.parentElement!;
      text += list.nodeName === "OL" ? `${[...list.children].indexOf(node) + 1}. ` : "- ";
    }
    for (const child of node.childNodes) read(child, bold || isBold(node), italic || isItalic(node));
    if (isBlock) newLine();
  };
  for (const child of root.childNodes) read(child, false, false);

  const cut = text.length - text.trimStart().length;
  text = text.trim();
  return {
    text,
    marks: marks
      .map((m) => ({ ...m, start: Math.max(m.start - cut, 0), end: Math.min(m.end - cut, text.length) }))
      .filter((m) => m.start < m.end),
  };
}

export interface Piece {
  text: string;
  bold: boolean;
  italic: boolean;
}

export interface Line {
  /** "- " or "1. " in front of a list item. */
  bullet?: string;
  pieces: Piece[];
}

/** Cuts a question into lines, and each line where its look changes. */
export function linesOf({ text, marks }: { text: string; marks: Mark[] | null }): Line[] {
  let start = 0;
  return text.split("\n").map((line) => {
    const bullet = /^(- |\d{1,3}\. )(?=.)/.exec(line)?.[0];
    const from = start + (bullet?.length ?? 0);
    const to = start + line.length;
    start = to + 1;
    const inside = (marks ?? []).filter((m) => m.start < to && m.end > from);
    const cuts = [
      ...new Set([from, to, ...inside.flatMap((m) => [Math.max(m.start, from), Math.min(m.end, to)])]),
    ].sort((a, b) => a - b);
    const has = (style: Mark["style"], at: number) =>
      inside.some((m) => m.style === style && m.start <= at && m.end > at);
    return {
      bullet,
      pieces: cuts.slice(0, -1).map((at, i) => ({
        text: text.slice(at, cuts[i + 1]),
        bold: has("bold", at),
        italic: has("italic", at),
      })),
    };
  });
}
