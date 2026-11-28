CREATE TABLE "epic_labels" (
	"workspace_id" uuid NOT NULL,
	"epic_id" uuid NOT NULL,
	"label_id" uuid NOT NULL,
	CONSTRAINT "epic_labels_epic_id_label_id_pk" PRIMARY KEY("epic_id","label_id")
);
--> statement-breakpoint
DROP INDEX "epics_workspace_id_status_index";--> statement-breakpoint
ALTER TABLE "epics" ADD COLUMN "project_id" uuid;--> statement-breakpoint
ALTER TABLE "epic_labels" ADD CONSTRAINT "epic_labels_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "epic_labels" ADD CONSTRAINT "epic_labels_epic_id_epics_id_fk" FOREIGN KEY ("epic_id") REFERENCES "public"."epics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "epic_labels" ADD CONSTRAINT "epic_labels_label_id_labels_id_fk" FOREIGN KEY ("label_id") REFERENCES "public"."labels"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "epic_labels_label_id_index" ON "epic_labels" USING btree ("label_id");--> statement-breakpoint
ALTER TABLE "epics" ADD CONSTRAINT "epics_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "epics_project_id_status_index" ON "epics" USING btree ("project_id","status");