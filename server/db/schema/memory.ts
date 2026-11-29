import { sql } from 'drizzle-orm'
import { type AnyPgColumn, index, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { noteKinds } from '../../../shared/schemas/memory'
import { projects } from './projects'
import { tasks } from './tasks'
import { users } from './users'
import { workspaces } from './workspaces'

export const noteKind = pgEnum('note_kind', noteKinds)

export const notes = pgTable('notes', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  projectId: uuid().notNull().references(() => projects.id, { onDelete: 'cascade' }),
  kind: noteKind().notNull().default('fact'),
  body: text().notNull(),
  taskId: uuid().references(() => tasks.id, { onDelete: 'set null' }),
  supersededById: uuid().references((): AnyPgColumn => notes.id, { onDelete: 'set null' }),
  authorId: uuid().references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  index().on(t.workspaceId, t.projectId),
  index('notes_search_idx').using('gin', sql`to_tsvector('simple', ${t.body})`)
])
