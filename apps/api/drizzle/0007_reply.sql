ALTER TABLE "questions" ADD COLUMN "marks" jsonb;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "reply_to" text;--> statement-breakpoint
-- A reply holds words of an earlier answer, so it goes when that answer goes, like
-- the rewritten questions. The answers come first now: a reply that is being
-- saved holds a lock on them, so after that lock is gone this sees the reply.
CREATE OR REPLACE FUNCTION clear_answers_from_version() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  UPDATE public.questions q
  SET status = 'removed', statements = NULL, searched_for = NULL, error = NULL
  WHERE q.user_id = OLD.user_id
    AND q.id IN (SELECT c.question_id FROM public.citations c WHERE c.version_id = OLD.id);
  UPDATE public.questions q
  SET searched_for = NULL, reply_to = NULL
  WHERE q.user_id = OLD.user_id AND (q.searched_for IS NOT NULL OR q.reply_to IS NOT NULL)
    AND q.conversation_id IN (
      SELECT a.conversation_id FROM public.questions a JOIN public.citations c ON c.question_id = a.id
      WHERE c.version_id = OLD.id
    );
  DELETE FROM public.citations c
  WHERE c.user_id = OLD.user_id
    AND c.question_id IN (SELECT d.question_id FROM public.citations d WHERE d.version_id = OLD.id);
  RETURN OLD;
END
$$;
