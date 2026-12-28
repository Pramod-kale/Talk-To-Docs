/** What a page is made of once it has been read, whatever the file type. */
export type Block =
  | { type: "heading"; text: string }
  | { type: "paragraph"; text: string }
  | { type: "table"; rows: string[][] };

export interface ReadPage {
  number: number;
  /** "text" comes from the file itself; "image" was read from a picture by a model. */
  source: "text" | "image";
  blocks: Block[];
  /** Shown to the user, so written for them. */
  warning?: string;
}

export function blockText(block: Block): string {
  return block.type === "table" ? block.rows.map((r) => r.join(" | ")).join("\n") : block.text;
}

const PART_LENGTH = 4000;

/** Word and text files have no fixed pages, so they are cut into parts of about a page. */
export function splitIntoParts(blocks: Block[]): Block[][] {
  const parts: Block[][] = [];
  let length = Infinity;
  for (const block of blocks) {
    const size = blockText(block).length;
    if (length + size > PART_LENGTH || (block.type === "heading" && length > PART_LENGTH / 2)) {
      parts.push([]);
      length = 0;
    }
    parts.at(-1)!.push(block);
    length += size;
  }
  return parts;
}
