ALTER TABLE "members" ADD COLUMN "onboarding_hidden_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "is_example" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "projects_one_example" ON "projects" USING btree ("workspace_id") WHERE "projects"."is_example";