-- The worker has to find waiting files without knowing whose they are, which
-- row-level security forbids. This function is the only exception: it hands over
-- one version and says whose it is, and nothing else. The worker then reads the
-- file as that user, like every other query.
CREATE FUNCTION claim_next_version(lease_seconds integer)
RETURNS TABLE (id uuid, user_id text, attempt integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  UPDATE public.document_versions v
  SET status = 'failed', lease_until = NULL,
      error = 'Reading this file stopped several times. Try again, or upload a different copy.'
  WHERE v.status = 'reading' AND v.lease_until < now() AND v.attempts >= 3;

  RETURN QUERY
  UPDATE public.document_versions v
  SET status = 'reading', attempts = v.attempts + 1, lease_until = now() + make_interval(secs => lease_seconds)
  WHERE v.id = (
    SELECT w.id FROM public.document_versions w
    WHERE w.status = 'queued' OR (w.status = 'reading' AND w.lease_until < now())
    ORDER BY w.created_at
    LIMIT 1
    FOR UPDATE SKIP LOCKED
  )
  RETURNING v.id, v.user_id, v.attempts;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION claim_next_version(integer) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION claim_next_version(integer) TO app_user;
