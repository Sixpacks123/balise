CREATE TYPE "public"."view_display" AS ENUM('list', 'board');--> statement-breakpoint
CREATE TYPE "public"."view_scope" AS ENUM('personal', 'shared');--> statement-breakpoint
ALTER TABLE "saved_filters" ALTER COLUMN "project_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "saved_filters" ADD COLUMN "scope" "view_scope" DEFAULT 'personal' NOT NULL;--> statement-breakpoint
ALTER TABLE "saved_filters" ADD COLUMN "display" "view_display" DEFAULT 'list' NOT NULL;--> statement-breakpoint
ALTER TABLE "saved_filters" ADD COLUMN "sort" jsonb;--> statement-breakpoint
ALTER TABLE "saved_filters" ADD COLUMN "layout" jsonb;--> statement-breakpoint
ALTER TABLE "saved_filters" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
CREATE INDEX "saved_filters_workspace_id_scope_index" ON "saved_filters" USING btree ("workspace_id","scope");