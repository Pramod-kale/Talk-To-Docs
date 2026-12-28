import type { Evidence } from "./evidence.js";

export interface Statement {
  text: string;
  sources: number[];
}

export interface Problem {
  statement: number;
  reason: string;
}

/** Numbers as values, so that "1,377" and "1377.0" are the same. */
export function numbersIn(text: string): string[] {
  const found = text.match(/\d+(?:[,\u00a0\u202f]\d{2,3})*(?:\.\d+)?/g) ?? [];
  return found.map((n) => String(Number(n.replace(/[^\d.]/g, ""))));
}

/**
 * Checks that need no model: every statement cites evidence that was supplied,
 * and every number in it is in that evidence. A document can't talk its way
 * past these. A number that repeats the question, such as the year, may also
 * stand elsewhere in the same document.
 */
export function checkStatements(statements: Statement[], evidence: Evidence[], question = ""): Problem[] {
  const asked = new Set(numbersIn(question));
  const byNumber = new Map(evidence.map((e) => [e.number, e]));
  return statements.flatMap((statement, i) => {
    const problem = (reason: string) => [{ statement: i + 1, reason }];
    const cited = statement.sources.map((n) => byNumber.get(n));
    if (cited.length === 0) return problem("It cites no source.");
    if (cited.some((e) => !e)) return problem("It cites a source that does not exist.");
    const known = new Set(
      cited.flatMap((e) => numbersIn([e!.text, e!.title, e!.passage.section, e!.passage.documentName].filter(Boolean).join(" "))),
    );
    const elsewhere = new Set(
      evidence
        .filter((e) => cited.some((c) => c!.passage.versionId === e.passage.versionId))
        .flatMap((e) => numbersIn(e.text)),
    );
    const unknown = numbersIn(statement.text).filter((n) => !known.has(n) && !(asked.has(n) && elsewhere.has(n)));
    return unknown.length
      ? problem(`These numbers are not in the sources it cites: ${[...new Set(unknown)].join(", ")}.`)
      : [];
  });
}
