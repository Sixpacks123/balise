CREATE TYPE "public"."gitlab_import_state" AS ENUM('none', 'opened', 'all');--> statement-breakpoint
CREATE TABLE "gitlab_issue_queue" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"link_id" uuid NOT NULL,
	"task_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_error" text,
	CONSTRAINT "gitlab_issue_queue_taskId_unique" UNIQUE("task_id")
);
--> statement-breakpoint
CREATE TABLE "gitlab_skipped_issues" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"link_id" uuid NOT NULL,
	"issue_iid" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gitlab_skipped_issues_linkId_issueIid_unique" UNIQUE("link_id","issue_iid")
);
--> statement-breakpoint
ALTER TABLE "gitlab_links" ADD COLUMN "import_state" "gitlab_import_state" DEFAULT 'opened' NOT NULL;--> statement-breakpoint
ALTER TABLE "gitlab_links" ADD COLUMN "import_labels" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "gitlab_links" ADD COLUMN "import_pending_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "gitlab_issue_queue" ADD CONSTRAINT "gitlab_issue_queue_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gitlab_issue_queue" ADD CONSTRAINT "gitlab_issue_queue_link_id_gitlab_links_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."gitlab_links"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gitlab_issue_queue" ADD CONSTRAINT "gitlab_issue_queue_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gitlab_skipped_issues" ADD CONSTRAINT "gitlab_skipped_issues_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gitlab_skipped_issues" ADD CONSTRAINT "gitlab_skipped_issues_link_id_gitlab_links_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."gitlab_links"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gitlab_issue_queue_next_attempt_at_index" ON "gitlab_issue_queue" USING btree ("next_attempt_at");