ALTER TABLE "agent_usage" DROP CONSTRAINT "agent_usage_agent_id_day_pk";--> statement-breakpoint
ALTER TABLE "agent_usage" ADD COLUMN "tool" text;--> statement-breakpoint
ALTER TABLE "agent_usage" ADD COLUMN "task_id" uuid;--> statement-breakpoint
ALTER TABLE "agent_usage" ADD CONSTRAINT "agent_usage_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_usage" ADD CONSTRAINT "agent_usage_agentId_day_tool_taskId_unique" UNIQUE NULLS NOT DISTINCT("agent_id","day","tool","task_id");