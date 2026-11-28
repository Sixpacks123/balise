-- Each epic goes to the project holding most of the tasks of its subtree, else to the oldest project of its workspace.
WITH RECURSIVE subtree AS (
	SELECT id AS root_id, id AS epic_id FROM epics
	UNION ALL
	SELECT subtree.root_id, child.id FROM epics child JOIN subtree ON child.parent_id = subtree.epic_id
),
counts AS (
	SELECT subtree.root_id, tasks.project_id, count(*) AS n, min(projects.created_at) AS project_created_at
	FROM subtree
	JOIN tasks ON tasks.epic_id = subtree.epic_id
	JOIN projects ON projects.id = tasks.project_id
	GROUP BY subtree.root_id, tasks.project_id
),
majority AS (
	SELECT DISTINCT ON (root_id) root_id, project_id FROM counts ORDER BY root_id, n DESC, project_created_at
)
UPDATE epics SET project_id = majority.project_id FROM majority WHERE epics.id = majority.root_id;
--> statement-breakpoint
UPDATE epics SET project_id = (
	SELECT projects.id FROM projects WHERE projects.workspace_id = epics.workspace_id ORDER BY projects.created_at LIMIT 1
) WHERE project_id IS NULL;
--> statement-breakpoint
DELETE FROM epics WHERE project_id IS NULL;
--> statement-breakpoint
UPDATE epics SET parent_id = NULL FROM epics parent WHERE epics.parent_id = parent.id AND parent.project_id <> epics.project_id;
--> statement-breakpoint
UPDATE tasks SET epic_id = NULL FROM epics WHERE tasks.epic_id = epics.id AND epics.project_id <> tasks.project_id;
