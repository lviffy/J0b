CREATE TABLE "tex_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"application_id" uuid,
	"tailored_resume_id" uuid,
	"title" text NOT NULL,
	"latex_source" text NOT NULL,
	"pdf_storage_key" text,
	"last_compile_ms" integer,
	"last_compile_error" text,
	"unverified_claims" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"cited_bullet_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tex_documents" ADD CONSTRAINT "tex_documents_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tex_documents" ADD CONSTRAINT "tex_documents_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tex_documents" ADD CONSTRAINT "tex_documents_tailored_resume_id_tailored_resumes_id_fk" FOREIGN KEY ("tailored_resume_id") REFERENCES "public"."tailored_resumes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_tex_documents_user" ON "tex_documents" USING btree ("user_id","updated_at");