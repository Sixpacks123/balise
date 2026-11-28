import { index, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { users } from './users'
import { workspaces } from './workspaces'

export const activityLog = pgTable('activity_log', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  actorId: uuid().references(() => users.id, { onDelete: 'set null' }),
  entityType: text().notNull(),
  entityId: uuid().notNull(),
  action: text().notNull(),
  data: jsonb().$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  index().on(t.workspaceId, t.createdAt)
])
