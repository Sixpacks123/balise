CREATE TYPE "public"."gitlab_note_origin" AS ENUM('balise', 'gitlab');--> statement-breakpoint
CREATE TABLE "gitlab_comment_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"task_issue_id" uuid NOT NULL,
	"comment_id" uuid,
	"note_id" integer NOT NULL,
	"origin" "gitlab_note_origin" NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gitlab_comment_notes_commentId_unique" UNIQUE("comment_id"),
	CONSTRAINT "gitlab_comment_notes_taskIssueId_noteId_unique" UNIQUE("task_issue_id","note_id")
);
--> statement-breakpoint
ALTER TABLE "gitlab_task_issues" ADD COLUMN "linked_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "gitlab_comment_notes" ADD CONSTRAINT "gitlab_comment_notes_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gitlab_comment_notes" ADD CONSTRAINT "gitlab_comment_notes_task_issue_id_gitlab_task_issues_id_fk" FOREIGN KEY ("task_issue_id") REFERENCES "public"."gitlab_task_issues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gitlab_comment_notes" ADD CONSTRAINT "gitlab_comment_notes_comment_id_comments_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."comments"("id") ON DELETE set null ON UPDATE no action;