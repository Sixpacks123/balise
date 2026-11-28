CREATE TYPE "public"."project_kind" AS ENUM('development', 'general');--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "kind" "project_kind" DEFAULT 'development' NOT NULL;