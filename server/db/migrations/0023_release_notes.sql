ALTER TABLE "projects" ADD COLUMN "release_note_sections" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "releases" ADD COLUMN "notes" text DEFAULT '' NOT NULL;