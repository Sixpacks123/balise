ALTER TYPE "public"."gitlab_item_kind" ADD VALUE 'commit';--> statement-breakpoint
CREATE TABLE "journal_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"day" date NOT NULL,
	"body" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "journal_notes_workspaceId_userId_day_unique" UNIQUE("workspace_id","user_id","day")
);
--> statement-breakpoint
ALTER TABLE "gitlab_items" ADD COLUMN "author_email" text;--> statement-breakpoint
ALTER TABLE "journal_notes" ADD CONSTRAINT "journal_notes_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_notes" ADD CONSTRAINT "journal_notes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gitlab_items_workspace_id_kind_updated_at_index" ON "gitlab_items" USING btree ("workspace_id","kind","updated_at");