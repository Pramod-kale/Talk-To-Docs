CREATE TABLE "pages" (
	"version_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"number" integer NOT NULL,
	"source" text NOT NULL,
	"blocks" jsonb NOT NULL,
	"warning" text,
	CONSTRAINT "pages_version_id_number_pk" PRIMARY KEY("version_id","number")
);
--> statement-breakpoint
ALTER TABLE "pages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "passages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"version_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"position" integer NOT NULL,
	"section" text,
	"first_page" integer NOT NULL,
	"last_page" integer NOT NULL,
	"pieces" jsonb NOT NULL,
	"text" text NOT NULL,
	CONSTRAINT "passages_position_key" UNIQUE("version_id","position")
);
--> statement-breakpoint
ALTER TABLE "passages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "version_files" (
	"version_id" uuid PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"data" "bytea" NOT NULL
);
--> statement-breakpoint
ALTER TABLE "version_files" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "document_versions" ADD COLUMN "kind" text NOT NULL;--> statement-breakpoint
ALTER TABLE "document_versions" ADD COLUMN "size" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "document_versions" ADD COLUMN "sha256" text NOT NULL;--> statement-breakpoint
ALTER TABLE "document_versions" ADD COLUMN "pages_read" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "document_versions" ADD COLUMN "error" text;--> statement-breakpoint
ALTER TABLE "document_versions" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "document_versions" ADD COLUMN "lease_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_id_user_id_key" UNIQUE("id","user_id");--> statement-breakpoint
ALTER TABLE "pages" ADD CONSTRAINT "pages_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pages" ADD CONSTRAINT "pages_version_fk" FOREIGN KEY ("version_id","user_id") REFERENCES "public"."document_versions"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "passages" ADD CONSTRAINT "passages_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "passages" ADD CONSTRAINT "passages_version_fk" FOREIGN KEY ("version_id","user_id") REFERENCES "public"."document_versions"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "version_files" ADD CONSTRAINT "version_files_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "version_files" ADD CONSTRAINT "version_files_version_fk" FOREIGN KEY ("version_id","user_id") REFERENCES "public"."document_versions"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "passages_user_id_idx" ON "passages" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "document_versions_same_file_idx" ON "document_versions" USING btree ("user_id","sha256") WHERE is_current;--> statement-breakpoint
CREATE INDEX "document_versions_waiting_idx" ON "document_versions" USING btree ("created_at") WHERE status in ('queued', 'reading');--> statement-breakpoint
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_kind_check" CHECK (kind in ('pdf', 'docx', 'text'));--> statement-breakpoint
CREATE POLICY "owner_only" ON "pages" AS PERMISSIVE FOR ALL TO "app_user" USING (user_id = current_setting('app.user_id', true)) WITH CHECK (user_id = current_setting('app.user_id', true));--> statement-breakpoint
CREATE POLICY "owner_only" ON "passages" AS PERMISSIVE FOR ALL TO "app_user" USING (user_id = current_setting('app.user_id', true)) WITH CHECK (user_id = current_setting('app.user_id', true));--> statement-breakpoint
CREATE POLICY "owner_only" ON "version_files" AS PERMISSIVE FOR ALL TO "app_user" USING (user_id = current_setting('app.user_id', true)) WITH CHECK (user_id = current_setting('app.user_id', true));