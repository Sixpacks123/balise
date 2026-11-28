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
) AS defaults(category, color, position);
--> statement-breakpoint
UPDATE "tasks" SET "status_id" = "project_statuses"."id"
FROM "project_statuses"
WHERE "project_statuses"."project_id" = "tasks"."project_id" AND "project_statuses"."category" = "tasks"."status";
