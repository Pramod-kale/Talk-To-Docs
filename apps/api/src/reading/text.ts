import type { Block } from "./blocks.js";

const tableDivider = /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/;
const cells = (line: string) =>
  line.trim().replace(/^\|/, "").replace(/\|$/, "").split(/(?<!\\)\|/).map((c) => plain(c.replaceAll("\\|", "|")));
const plain = (text: string) =>
  text.replace(/<br\s*\/?>/gi, " ").replace(/\*\*(?=[^*]*[\p{L}\d])([^*]+)\*\*/gu, "$1").replace(/`([^`]+)`/g, "$1").replace(/\s+/g, " ").trim();

/**
 * Reads plain text and Markdown: headings, pipe tables, and paragraphs split by
 * empty lines, or by every line break if `eachLine` is set.
 */
export function textBlocks(text: string, { eachLine = false } = {}): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  const finish = () => {
    const joined = plain(paragraph.join(" "));
    if (joined) blocks.push({ type: "paragraph", text: joined });
    paragraph = [];
  };
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const heading = /^#{1,6}\s+(.+?)\s*#*$/.exec(line);
    if (line.includes("|") && tableDivider.test(lines[i + 1]?.trim() ?? "")) {
      finish();
      const rows = [cells(line)];
      for (i += 2; i < lines.length && lines[i]!.includes("|"); i++) rows.push(cells(lines[i]!));
      i--;
      const width = Math.max(...rows.map((r) => r.length));
      blocks.push({ type: "table", rows: rows.map((r) => [...r, ...Array<string>(width - r.length).fill("")]) });
    } else if (heading) {
      finish();
      blocks.push({ type: "heading", text: plain(heading[1]!) });
    } else if (!line.trim()) finish();
    else {
      // Each list item is its own paragraph.
      if (eachLine || /^\s*(?:[-*+•]|\d+[.)])\s/.test(line)) finish();
      paragraph.push(line);
    }
  }
  finish();
  return blocks;
}
