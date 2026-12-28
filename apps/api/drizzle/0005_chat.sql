CREATE TABLE "citations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"question_id" uuid NOT NULL,
	"version_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"statement" integer,
	"position" integer NOT NULL,
	"page" integer NOT NULL,
	"section" text,
	"quote" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "citations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"title" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "conversations_id_user_id_key" UNIQUE("id","user_id")
);
--> statement-breakpoint
ALTER TABLE "conversations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"text" text NOT NULL,
	"searched_for" text,
	"status" text DEFAULT 'queued' NOT NULL,
	"statements" jsonb,
	"error" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"lease_until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "questions_id_user_id_key" UNIQUE("id","user_id")
);
--> statement-breakpoint
ALTER TABLE "questions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "citations" ADD CONSTRAINT "citations_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "citations" ADD CONSTRAINT "citations_question_fk" FOREIGN KEY ("question_id","user_id") REFERENCES "public"."questions"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "citations" ADD CONSTRAINT "citations_version_fk" FOREIGN KEY ("version_id","user_id") REFERENCES "public"."document_versions"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_conversation_fk" FOREIGN KEY ("conversation_id","user_id") REFERENCES "public"."conversations"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "citations_question_id_idx" ON "citations" USING btree ("question_id");--> statement-breakpoint
CREATE INDEX "citations_version_id_idx" ON "citations" USING btree ("version_id");--> statement-breakpoint
CREATE INDEX "citations_user_id_idx" ON "citations" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "conversations_user_id_idx" ON "conversations" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "questions_conversation_id_idx" ON "questions" USING btree ("conversation_id");--> statement-breakpoint
CREATE INDEX "questions_user_id_idx" ON "questions" USING btree ("user_id");--> statement-breakpoint
CREATE POLICY "owner_only" ON "citations" AS PERMISSIVE FOR ALL TO "app_user" USING (user_id = current_setting('app.user_id', true)) WITH CHECK (user_id = current_setting('app.user_id', true));--> statement-breakpoint
CREATE POLICY "owner_only" ON "conversations" AS PERMISSIVE FOR ALL TO "app_user" USING (user_id = current_setting('app.user_id', true)) WITH CHECK (user_id = current_setting('app.user_id', true));--> statement-breakpoint
CREATE POLICY "owner_only" ON "questions" AS PERMISSIVE FOR ALL TO "app_user" USING (user_id = current_setting('app.user_id', true)) WITH CHECK (user_id = current_setting('app.user_id', true));--> statement-breakpoint
-- Deleted means gone, and that includes answers taken from the document. This
-- sits in the database so that no way of deleting a document can forget it.
CREATE FUNCTION clear_answers_from_version() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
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
--> statement-breakpoint
CREATE TRIGGER clear_answers BEFORE DELETE ON "document_versions"
FOR EACH ROW EXECUTE FUNCTION clear_answers_from_version();--> statement-breakpoint
-- Like claim_next_version: hands the worker one waiting question and says whose it is.
CREATE FUNCTION claim_next_question(lease_seconds integer)
RETURNS TABLE (id uuid, user_id text, attempt integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  UPDATE public.questions q
  SET status = 'failed', lease_until = NULL, error = 'Something went wrong while answering. Please try again.'
  WHERE q.status IN ('searching', 'writing', 'reviewing', 'rechecking') AND q.lease_until < now() AND q.attempts >= 2;

  RETURN QUERY
  UPDATE public.questions q
  SET status = 'searching', attempts = q.attempts + 1, lease_until = now() + make_interval(secs => lease_seconds)
  WHERE q.id = (
    SELECT w.id FROM public.questions w
    WHERE w.status = 'queued'
      OR (w.status IN ('searching', 'writing', 'reviewing', 'rechecking') AND w.lease_until < now())
    ORDER BY w.created_at
    LIMIT 1
    FOR UPDATE SKIP LOCKED
  )
  RETURNING q.id, q.user_id, q.attempts;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION claim_next_question(integer) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION claim_next_question(integer) TO app_user;
