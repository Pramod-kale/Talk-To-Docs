import { pieceText } from "../reading/passages.js";
import type { FoundPassage } from "./search.js";

/** One numbered piece of a document that a statement can cite. */
export interface Evidence {
  number: number;
  passage: FoundPassage;
  page: number;
  text: string;
}

/** Numbers every paragraph and every table row, so a citation points at one of them. */
export function numberEvidence(passages: FoundPassage[]): Evidence[] {
  const found: Omit<Evidence, "number">[] = passages.flatMap((passage) =>
    passage.pieces.flatMap((piece) => {
      const texts =
        "rows" in piece
          ? piece.rows.map((row) => pieceText({ ...piece, rows: [row] }))
          : [piece.text];
      return texts.map((text) => ({ passage, page: piece.page, text }));
    }),
  );
  return found.map((e, i) => ({ number: i + 1, ...e }));
}

/** Lays the evidence out for a model, grouped by passage. */
export function evidenceText(evidence: Evidence[]): string {
  let last: FoundPassage | undefined;
  return evidence
    .map(({ number, passage, text }) => {
      const heading =
        passage === last ? "" : `\nDocument: ${passage.documentName}${passage.section ? `. Section: ${passage.section}` : ""}\n`;
      last = passage;
      return `${heading}[${number}] ${text}`;
    })
    .join("\n")
    .trim();
}
