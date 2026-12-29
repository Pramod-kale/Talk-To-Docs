import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  customType,
  foreignKey,
  index,
  integer,
  jsonb,
  pgPolicy,
  pgSchema,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  vector,
} from "drizzle-orm/pg-core";
import type { Block } from "../reading/blocks.js";
import type { Piece } from "../reading/passages.js";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

/*
 * Accounts. The fields are the ones Better Auth expects. They sit in their own
 * schema, which only the app_auth role can use.
 */
export const authSchema = pgSchema("auth");

export const user = authSchema.table("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const session = authSchema.table(
  "session",
  {
    id: text("id").primaryKey(),
    token: text("token").notNull().unique(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("session_user_id_idx").on(t.userId)],
);

export const account = authSchema.table(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("account_user_id_idx").on(t.userId)],
);

export const verification = authSchema.table("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const rateLimit = authSchema.table("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

/*
 * User data. Every table here has a user_id and the policy below, so a query
 * that forgets to filter by owner returns nothing instead of someone else's rows.
 */
const ownerOnly = () =>
  pgPolicy("owner_only", {
    for: "all",
    to: "app_user",
    using: sql`user_id = current_setting('app.user_id', true)`,
    withCheck: sql`user_id = current_setting('app.user_id', true)`,
  });

const ownerId = () =>
  text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" });

export const documents = pgTable(
  "documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: ownerId(),
    name: text("name").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("documents_id_user_id_key").on(t.id, t.userId),
    index("documents_user_id_idx").on(t.userId),
    ownerOnly(),
  ],
);

export const fileKinds = ["pdf", "docx", "text"] as const;
export type FileKind = (typeof fileKinds)[number];

export const versionStatus = ["queued", "reading", "ready", "failed"] as const;

export const documentVersions = pgTable(
  "document_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    documentId: uuid("document_id").notNull(),
    userId: ownerId(),
    number: integer("number").notNull(),
    // Exactly one version answers questions. Replacing a document clears this
    // on the old version in the same transaction that adds the new one.
    isCurrent: boolean("is_current").notNull().default(true),
    fileName: text("file_name").notNull(),
    kind: text("kind", { enum: fileKinds }).notNull(),
    size: integer("size").notNull(),
    sha256: text("sha256").notNull(),
    status: text("status", { enum: versionStatus }).notNull().default("queued"),
    pageCount: integer("page_count"),
    pagesRead: integer("pages_read").notNull().default(0),
    /** Why reading failed. Shown to the user, so written for them. */
    error: text("error"),
    // The worker takes a version by setting a lease. If the worker stops, the
    // lease runs out and the version can be taken again.
    attempts: integer("attempts").notNull().default(0),
    leaseUntil: timestamp("lease_until", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    // Includes user_id, so a version can't be attached to another user's document.
    foreignKey({
      name: "document_versions_document_fk",
      columns: [t.documentId, t.userId],
      foreignColumns: [documents.id, documents.userId],
    }).onDelete("cascade"),
    unique("document_versions_id_user_id_key").on(t.id, t.userId),
    unique("document_versions_number_key").on(t.documentId, t.number),
    uniqueIndex("document_versions_one_current_idx").on(t.documentId).where(sql`is_current`),
    uniqueIndex("document_versions_same_file_idx").on(t.userId, t.sha256).where(sql`is_current`),
    index("document_versions_user_id_idx").on(t.userId),
    index("document_versions_waiting_idx").on(t.createdAt).where(sql`status in ('queued', 'reading')`),
    check("document_versions_status_check", sql`status in ('queued', 'reading', 'ready', 'failed')`),
    check("document_versions_kind_check", sql`kind in ('pdf', 'docx', 'text')`),
    ownerOnly(),
  ],
);

const keywords = customType<{ data: string }>({ dataType: () => "tsvector" });
const bytes = customType<{ data: Buffer }>({ dataType: () => "bytea" });

/** Ties a row to a version of the same user, and removes it with that version. */
const belongsToVersion = (name: string, t: { versionId: AnyPgColumn; userId: AnyPgColumn }) =>
  foreignKey({
    name,
    columns: [t.versionId, t.userId],
    foreignColumns: [documentVersions.id, documentVersions.userId],
  }).onDelete("cascade");

/** The uploaded file. Kept apart so that listing documents never loads it. */
export const versionFiles = pgTable(
  "version_files",
  {
    versionId: uuid("version_id").primaryKey(),
    userId: ownerId(),
    data: bytes("data").notNull(),
  },
  (t) => [belongsToVersion("version_files_version_fk", t), ownerOnly()],
);

/** What the app read on each page. Word and text files are cut into parts instead. */
export const pages = pgTable(
  "pages",
  {
    versionId: uuid("version_id").notNull(),
    userId: ownerId(),
    number: integer("number").notNull(),
    source: text("source", { enum: ["text", "image"] }).notNull(),
    blocks: jsonb("blocks").$type<Block[]>().notNull(),
    warning: text("warning"),
  },
  (t) => [
    primaryKey({ columns: [t.versionId, t.number] }),
    belongsToVersion("pages_version_fk", t),
    ownerOnly(),
  ],
);

/** The pieces of a version that search looks through. */
export const passages = pgTable(
  "passages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    versionId: uuid("version_id").notNull(),
    userId: ownerId(),
    position: integer("position").notNull(),
    section: text("section"),
    firstPage: integer("first_page").notNull(),
    lastPage: integer("last_page").notNull(),
    pieces: jsonb("pieces").$type<Piece[]>().notNull(),
    text: text("text").notNull(),
    // The length belongs to the search model, bge-m3. Another model needs its
    // own length here, and every document has to be read again.
    embedding: vector("embedding", { dimensions: 1024 }).notNull(),
    keywords: keywords("keywords")
      .notNull()
      .generatedAlwaysAs(sql`to_tsvector('english', coalesce(section, '') || ' ' || text)`),
  },
  (t) => [
    unique("passages_position_key").on(t.versionId, t.position),
    index("passages_user_id_idx").on(t.userId),
    // Search compares the question with every passage of the user, on purpose. An
    // approximate vector index combined with the ownership rule can miss passages
    // without any error, and the limits per account keep an exact search fast.
    belongsToVersion("passages_version_fk", t),
    ownerOnly(),
  ],
);

export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: ownerId(),
    /** The first question. */
    title: text("title").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("conversations_id_user_id_key").on(t.id, t.userId),
    index("conversations_user_id_idx").on(t.userId),
    ownerOnly(),
  ],
);

export const questionStatus = [
  "queued",
  "searching",
  "writing",
  "reviewing",
  "rechecking",
  "answered",
  /** The documents don't cover it. */
  "not_found",
  /** The two models could not agree. */
  "disagreed",
  "failed",
  /** A document that the answer used was deleted, and the answer with it. */
  "removed",
] as const;
export type QuestionStatus = (typeof questionStatus)[number];

export interface Mark {
  start: number;
  end: number;
  style: "bold" | "italic";
}

/** A question and what came of it. */
export const questions = pgTable(
  "questions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    conversationId: uuid("conversation_id").notNull(),
    userId: ownerId(),
    text: text("text").notNull(),
    /** Which parts of the text are bold or italic. Only for showing it: the models get the plain text. */
    marks: jsonb("marks").$type<Mark[]>(),
    /** The part of an earlier answer that the user replies to. It goes away with that answer. */
    replyTo: text("reply_to"),
    /** A follow-up written out in full, if that was needed to search for it. */
    searchedFor: text("searched_for"),
    status: text("status", { enum: questionStatus }).notNull().default("queued"),
    /** The sentences of the answer. Their sources are in citations. */
    statements: jsonb("statements").$type<string[]>(),
    error: text("error"),
    attempts: integer("attempts").notNull().default(0),
    leaseUntil: timestamp("lease_until", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("questions_id_user_id_key").on(t.id, t.userId),
    index("questions_conversation_id_idx").on(t.conversationId),
    index("questions_user_id_idx").on(t.userId),
    foreignKey({
      name: "questions_conversation_fk",
      columns: [t.conversationId, t.userId],
      foreignColumns: [conversations.id, conversations.userId],
    }).onDelete("cascade"),
    ownerOnly(),
  ],
);

/**
 * What an answer rests on, or the closest sections if there is no answer. The
 * quote is copied from the document. Deleting a document clears every answer
 * that has a citation here (see the migration "chat").
 */
export const citations = pgTable(
  "citations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    questionId: uuid("question_id").notNull(),
    versionId: uuid("version_id").notNull(),
    userId: ownerId(),
    /** Which sentence it supports, from 0. Empty for a closest section. */
    statement: integer("statement"),
    position: integer("position").notNull(),
    page: integer("page").notNull(),
    section: text("section"),
    quote: text("quote").notNull(),
  },
  (t) => [
    index("citations_question_id_idx").on(t.questionId),
    index("citations_version_id_idx").on(t.versionId),
    index("citations_user_id_idx").on(t.userId),
    foreignKey({
      name: "citations_question_fk",
      columns: [t.questionId, t.userId],
      foreignColumns: [questions.id, questions.userId],
    }).onDelete("cascade"),
    belongsToVersion("citations_version_fk", t),
    ownerOnly(),
  ],
);
