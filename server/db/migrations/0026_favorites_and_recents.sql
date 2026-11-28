CREATE TYPE "public"."favorite_kind" AS ENUM('project', 'task', 'saved_filter');--> statement-breakpoint
CREATE TYPE "public"."recent_kind" AS ENUM('project', 'task');--> statement-breakpoint
CREATE TABLE "favorites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" "favorite_kind" NOT NULL,
	"item_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "favorites_workspaceId_userId_kind_itemId_unique" UNIQUE("workspace_id","user_id","kind","item_id")
);
--> statement-breakpoint
CREATE TABLE "recent_items" (
	"workspace_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" "recent_kind" NOT NULL,
	"item_id" uuid NOT NULL,
	"viewed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recent_items_workspace_id_user_id_kind_item_id_pk" PRIMARY KEY("workspace_id","user_id","kind","item_id")
);
--> statement-breakpoint
ALTER TABLE "favorites" ADD CONSTRAINT "favorites_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "favorites" ADD CONSTRAINT "favorites_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recent_items" ADD CONSTRAINT "recent_items_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recent_items" ADD CONSTRAINT "recent_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "favorites_workspace_id_user_id_position_index" ON "favorites" USING btree ("workspace_id","user_id","position");--> statement-breakpoint
CREATE INDEX "recent_items_workspace_id_user_id_viewed_at_index" ON "recent_items" USING btree ("workspace_id","user_id","viewed_at");