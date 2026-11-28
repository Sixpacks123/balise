CREATE TYPE "public"."gitlab_sync_mode" AS ENUM('read', 'two_way');--> statement-breakpoint
CREATE TABLE "gitlab_task_issues" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"link_id" uuid NOT NULL,
	"task_id" uuid NOT NULL,
	"issue_iid" integer NOT NULL,
	"url" text NOT NULL,
	"snapshot" jsonb NOT NULL,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	"remote_updated_at" timestamp with time zone NOT NULL,
	"pending_at" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone,
	"last_error" text,
	CONSTRAINT "gitlab_task_issues_taskId_unique" UNIQUE("task_id"),
	CONSTRAINT "gitlab_task_issues_linkId_issueIid_unique" UNIQUE("link_id","issue_iid")
);
--> statement-breakpoint
ALTER TABLE "gitlab_links" ADD COLUMN "mode" "gitlab_sync_mode" DEFAULT 'read' NOT NULL;--> statement-breakpoint
ALTER TABLE "gitlab_task_issues" ADD CONSTRAINT "gitlab_task_issues_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gitlab_task_issues" ADD CONSTRAINT "gitlab_task_issues_link_id_gitlab_links_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."gitlab_links"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gitlab_task_issues" ADD CONSTRAINT "gitlab_task_issues_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gitlab_task_issues_next_attempt_at_index" ON "gitlab_task_issues" USING btree ("next_attempt_at");--> statement-breakpoint
CREATE UNIQUE INDEX "gitlab_links_two_way_unique" ON "gitlab_links" USING btree ("gitlab_project_id") WHERE "gitlab_links"."mode" = 'two_way';