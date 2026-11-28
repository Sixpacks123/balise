import { index, integer, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'
import { workspaces } from './workspaces'

export const projects = pgTable('projects', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  key: text().notNull(),
  name: text().notNull(),
  description: text().notNull().default(''),
  taskCounter: integer().notNull().default(0),
  archivedAt: timestamp({ withTimezone: true }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  unique().on(t.workspaceId, t.key),
  index().on(t.workspaceId)
])
