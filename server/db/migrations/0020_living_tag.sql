ALTER TABLE "gitlab_items" ADD COLUMN "draft" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "gitlab_items" ADD COLUMN "author_id" integer;--> statement-breakpoint
ALTER TABLE "gitlab_items" ADD COLUMN "reviewers" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "gitlab_items" ADD COLUMN "assignees" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "gitlab_items" ADD COLUMN "target_branch" text;--> statement-breakpoint
ALTER TABLE "gitlab_items" ADD COLUMN "merge_status" text;