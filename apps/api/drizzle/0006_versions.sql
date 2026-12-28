-- A replaced version is not read, unless the user restores it.
CREATE OR REPLACE FUNCTION claim_next_version(lease_seconds integer)
RETURNS TABLE (id uuid, user_id text, attempt integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  UPDATE public.document_versions v
  SET status = 'failed', lease_until = NULL,
      error = 'Reading this file stopped several times. Try again, or upload a different copy.'
  WHERE v.is_current AND v.status = 'reading' AND v.lease_until < now() AND v.attempts >= 3;

  RETURN QUERY
  UPDATE public.document_versions v
  SET status = 'reading', attempts = v.attempts + 1, lease_until = now() + make_interval(secs => lease_seconds)
  WHERE v.id = (
    SELECT w.id FROM public.document_versions w
    WHERE w.is_current AND (w.status = 'queued' OR (w.status = 'reading' AND w.lease_until < now()))
    ORDER BY w.created_at
    LIMIT 1
    FOR UPDATE SKIP LOCKED
  )
  RETURNING v.id, v.user_id, v.attempts;
END
$$;
--> statement-breakpoint
-- A follow-up is rewritten with words from earlier answers, so when one of those
-- answers goes, the rewritten questions in that conversation go with it.
CREATE OR REPLACE FUNCTION clear_answers_from_version() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  UPDATE public.questions q
  SET searched_for = NULL
  WHERE q.user_id = OLD.user_id AND q.searched_for IS NOT NULL
    AND q.conversation_id IN (
      SELECT a.conversation_id FROM public.questions a JOIN public.citations c ON c.question_id = a.id
      WHERE c.version_id = OLD.id
    );
  UPDATE public.questions q
  SET status = 'removed', statements = NULL, searched_for = NULL, error = NULL
  WHERE q.user_id = OLD.user_id
    AND q.id IN (SELECT c.question_id FROM public.citations c WHERE c.version_id = OLD.id);
  DELETE FROM public.citations c
  WHERE c.user_id = OLD.user_id
    AND c.question_id IN (SELECT d.question_id FROM public.citations d WHERE d.version_id = OLD.id);
  RETURN OLD;
END
$$;
