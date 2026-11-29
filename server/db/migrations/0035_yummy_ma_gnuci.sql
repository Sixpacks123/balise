CREATE TYPE "public"."tool_profile" AS ENUM('full', 'developer', 'planning');--> statement-breakpoint
ALTER TABLE "api_tokens" ADD COLUMN "tool_profile" "tool_profile" DEFAULT 'full' NOT NULL;--> statement-breakpoint
ALTER TABLE "agents" ADD COLUMN "tool_profile" "tool_profile" DEFAULT 'full' NOT NULL;