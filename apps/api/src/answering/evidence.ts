import { rowText } from "../reading/passages.js";
import type { FoundPassage } from "./search.js";

/** One numbered piece of a document that a statement can cite. */
export interface Evidence {
  number: number;
  passage: FoundPassage;
  page: number;
  text: string;
  /** For a table row, the title of its table. */
  title?: string;
}

/** Numbers every paragraph and every table row, so a citation points at one of them. */
export function numberEvidence(passages: FoundPassage[]): Evidence[] {
  const found: Omit<Evidence, "number">[] = passages.flatMap((passage) =>
    passage.pieces.flatMap((piece) => {
      const place = { passage, page: piece.page };
      if ("text" in piece) return [{ ...place, text: piece.text }];
      const { title } = piece;
      const rows = piece.rows.map((row) => ({ ...place, title, text: rowText(piece.header, row) }));
      return title ? [{ ...place, text: title }, ...rows] : rows;
    }),
  );
  return found.map((e, i) => ({ number: i + 1, ...e }));
}

/** Lays the evidence out for a model, grouped by passage. */
export function evidenceText(evidence: Evidence[]): string {
  let last: FoundPassage | undefined;
  let lastTitle: string | undefined;
  return evidence
    .map(({ number, passage, text, title }) => {
      const heading =
        passage === last ? "" : `\nDocument: ${passage.documentName}${passage.section ? `. Section: ${passage.section}` : ""}\n`;
      if (passage !== last) lastTitle = undefined;
      last = passage;
      // The title has a number of its own, unless only a row was cited.
      const caption = title && title !== lastTitle ? `(Table: ${title})\n` : "";
      lastTitle = title ?? text;
      return `${heading}${caption}[${number}] ${text}`;
    })
    .join("\n")
    .trim();
}
