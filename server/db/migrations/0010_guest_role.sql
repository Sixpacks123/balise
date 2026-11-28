ALTER TYPE "public"."member_role" ADD VALUE 'guest' BEFORE 'viewer';--> statement-breakpoint
CREATE TABLE "guest_projects" (
	"workspace_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	CONSTRAINT "guest_projects_workspace_id_user_id_project_id_pk" PRIMARY KEY("workspace_id","user_id","project_id")
);
--> statement-breakpoint
ALTER TABLE "invitations" ADD COLUMN "project_ids" uuid[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "guest_projects" ADD CONSTRAINT "guest_projects_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest_projects" ADD CONSTRAINT "guest_projects_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest_projects" ADD CONSTRAINT "guest_projects_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;