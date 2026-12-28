CREATE EXTENSION IF NOT EXISTS vector;--> statement-breakpoint
-- Passages from before this change have no vector, so they are made again. The pages are kept.
DELETE FROM "passages";--> statement-breakpoint
UPDATE "document_versions" SET "status" = 'queued', "attempts" = 0 WHERE "status" = 'ready';--> statement-breakpoint
ALTER TABLE "passages" ADD COLUMN "embedding" vector(1024) NOT NULL;--> statement-breakpoint
ALTER TABLE "passages" ADD COLUMN "keywords" "tsvector" GENERATED ALWAYS AS (to_tsvector('english', coalesce(section, '') || ' ' || text)) STORED NOT NULL;