CREATE TYPE "public"."gitlab_item_kind" AS ENUM('issue', 'merge_request', 'pipeline', 'tag', 'release');--> statement-breakpoint
CREATE TABLE "gitlab_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"link_id" uuid NOT NULL,
	"kind" "gitlab_item_kind" NOT NULL,
	"external_id" text NOT NULL,
	"title" text NOT NULL,
	"state" text NOT NULL,
	"url" text NOT NULL,
	"ref" text,
	"author" text,
	"task_id" uuid,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "gitlab_items_linkId_kind_externalId_unique" UNIQUE("link_id","kind","external_id")
);
--> statement-breakpoint
CREATE TABLE "gitlab_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"gitlab_project_id" integer NOT NULL,
	"path" text NOT NULL,
	"web_url" text NOT NULL,
	"last_synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gitlab_links_projectId_unique" UNIQUE("project_id")
);
--> statement-breakpoint
ALTER TABLE "gitlab_items" ADD CONSTRAINT "gitlab_items_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gitlab_items" ADD CONSTRAINT "gitlab_items_link_id_gitlab_links_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."gitlab_links"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gitlab_items" ADD CONSTRAINT "gitlab_items_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gitlab_links" ADD CONSTRAINT "gitlab_links_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gitlab_links" ADD CONSTRAINT "gitlab_links_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gitlab_items_workspace_id_task_id_index" ON "gitlab_items" USING btree ("workspace_id","task_id");--> statement-breakpoint
CREATE INDEX "gitlab_links_gitlab_project_id_index" ON "gitlab_links" USING btree ("gitlab_project_id");