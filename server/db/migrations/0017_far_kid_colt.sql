ALTER TABLE "users" ADD COLUMN "gitlab_user_id" integer;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "gitlab_username" text;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_gitlabUserId_unique" UNIQUE("gitlab_user_id");