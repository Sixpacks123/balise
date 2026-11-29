CREATE TABLE "project_statuses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"name" text,
	"category" "task_status" NOT NULL,
	"color" text NOT NULL,
	"position" double precision NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "status_id" uuid;--> statement-breakpoint
ALTER TABLE "project_statuses" ADD CONSTRAINT "project_statuses_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_statuses" ADD CONSTRAINT "project_statuses_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "project_statuses_workspace_id_project_id_index" ON "project_statuses" USING btree ("workspace_id","project_id");--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_status_id_project_statuses_id_fk" FOREIGN KEY ("status_id") REFERENCES "public"."project_statuses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tasks_status_id_index" ON "tasks" USING btree ("status_id");--> statement-breakpoint
-- Each project gets the six default statuses, and each task the status of its category.
INSERT INTO "project_statuses" ("workspace_id", "project_id", "category", "color", "position")
SELECT "projects"."workspace_id", "projects"."id", defaults.category::task_status, defaults.color, defaults.position
FROM "projects"
CROSS JOIN (VALUES
  ('backlog', 'neutral', 0),
  ('todo', 'info', 1),
  ('in_progress', 'warning', 2),
  ('in_review', 'secondary', 3),
  ('done', 'success', 4),
  ('canceled', 'neutral', 5)
) AS defaults(category, color, position);--> statement-breakpoint
UPDATE "tasks" SET "status_id" = "project_statuses"."id"
FROM "project_statuses"
WHERE "project_statuses"."project_id" = "tasks"."project_id" AND "project_statuses"."category" = "tasks"."status";--> statement-breakpoint
ALTER TABLE "tasks" ALTER COLUMN "status_id" SET NOT NULL;