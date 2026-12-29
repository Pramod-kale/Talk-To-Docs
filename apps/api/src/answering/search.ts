import { and, asc, desc, eq, inArray, type SQL, sql } from "drizzle-orm";
import type { UserDatabase } from "../db/client.js";
import { documents, documentVersions, passages } from "../db/schema.js";
import type { Piece } from "../reading/passages.js";

export interface FoundPassage {
  id: string;
  documentId: string;
  versionId: string;
  documentName: string;
  section: string | null;
  firstPage: number;
  lastPage: number;
  pieces: Piece[];
  /** How close the meaning is to the question, from 0 to 1. */
  similarity: number;
}

export type Embed = (texts: string[]) => Promise<number[][]>;

/** How many passages each kind of search puts forward. */
const CANDIDATES = 40;
/** Softens the difference between first and second place. 60 is the usual value for this method. */
const RANK_OFFSET = 60;

/**
 * Finds the passages that fit a question best, by keyword and by meaning.
 * Keywords catch names, codes and numbers. Meaning catches other wording.
 */
export async function searchPassages(
  db: UserDatabase,
  embed: Embed,
  userId: string,
  question: string,
  { documentIds, limit = 10 }: { documentIds?: string[]; limit?: number } = {},
): Promise<FoundPassage[]> {
  const [vector] = await embed([question]);
  const similarity = sql<number>`1 - (${passages.embedding} <=> ${JSON.stringify(vector)}::vector)`;
  // Any of the words may match, since a question rarely uses all the document's words.
  const query = sql`(
    select string_agg(quote_literal(word), ' | ')::tsquery
    from unnest(tsvector_to_array(to_tsvector('english', ${question}))) as word
  )`;
  const keywordRank = sql<number>`ts_rank_cd(${passages.keywords}, ${query}, 1)`;

  // Old versions, and files that are still being read, are never searched.
  const searchable = and(
    eq(documentVersions.isCurrent, true),
    eq(documentVersions.status, "ready"),
    documentIds && inArray(documentVersions.documentId, documentIds),
  );

  return db.asUser(userId, async (tx) => {
    const candidates = (order: SQL, extra?: SQL) =>
      tx
        .select({ id: passages.id })
        .from(passages)
        .innerJoin(documentVersions, eq(documentVersions.id, passages.versionId))
        .where(and(searchable, extra))
        .orderBy(order, asc(passages.id))
        .limit(CANDIDATES);

    const byMeaning = await candidates(desc(similarity));
    const byKeyword = await candidates(desc(keywordRank), sql`${passages.keywords} @@ ${query}`);

    const scores = new Map<string, number>();
    for (const list of [byMeaning, byKeyword]) {
      list.forEach(({ id }, i) => scores.set(id, (scores.get(id) ?? 0) + 1 / (RANK_OFFSET + i + 1)));
    }
    const best = [...scores].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([id]) => id);
    if (best.length === 0) return [];

    const rows = await tx
      .select({
        id: passages.id,
        documentId: documents.id,
        versionId: passages.versionId,
        documentName: documents.name,
        section: passages.section,
        firstPage: passages.firstPage,
        lastPage: passages.lastPage,
        pieces: passages.pieces,
        similarity,
      })
      .from(passages)
      .innerJoin(documentVersions, eq(documentVersions.id, passages.versionId))
      .innerJoin(documents, eq(documents.id, documentVersions.documentId))
      .where(inArray(passages.id, best));
    return best.flatMap((id) => rows.find((row) => row.id === id) ?? []);
  });
}

/** What the search model sees of a passage. The names say what the text alone may not. */
export const textToEmbed = (documentName: string, passage: { section: string | null; text: string }) =>
  [documentName, passage.section, passage.text].filter(Boolean).join("\n");
