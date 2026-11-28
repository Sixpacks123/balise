ALTER TYPE "public"."notification_kind" ADD VALUE 'review_requested';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'pipeline_failed';--> statement-breakpoint
ALTER TABLE "gitlab_items" ADD COLUMN "draft" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "gitlab_items" ADD COLUMN "author_id" integer;--> statement-breakpoint
ALTER TABLE "gitlab_items" ADD COLUMN "reviewers" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "gitlab_items" ADD COLUMN "assignees" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "gitlab_items" ADD COLUMN "target_branch" text;--> statement-breakpoint
ALTER TABLE "gitlab_items" ADD COLUMN "merge_status" text;--> statement-breakpoint
ALTER TABLE "gitlab_items" ADD COLUMN "opened_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "gitlab_item_id" uuid;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_gitlab_item_id_gitlab_items_id_fk" FOREIGN KEY ("gitlab_item_id") REFERENCES "public"."gitlab_items"("id") ON DELETE cascade ON UPDATE no action;