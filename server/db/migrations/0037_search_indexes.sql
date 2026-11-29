CREATE INDEX "comments_search_idx" ON "comments" USING gin (to_tsvector('simple', "body"));--> statement-breakpoint
CREATE INDEX "decisions_search_idx" ON "decisions" USING gin (to_tsvector('simple', "title" || ' ' || "context" || ' ' || "decision"));--> statement-breakpoint
CREATE INDEX "notes_search_idx" ON "notes" USING gin (to_tsvector('simple', "body"));