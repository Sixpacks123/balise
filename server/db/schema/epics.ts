import { type AnyPgColumn, index, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { projects } from './projects'
import { users } from './users'
import { workspaces } from './workspaces'

export const epicStatus = pgEnum('epic_status', ['planned', 'in_progress', 'done', 'canceled'])

export const epics = pgTable('epics', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  projectId: uuid().notNull().references(() => projects.id, { onDelete: 'cascade' }),
  parentId: uuid().references((): AnyPgColumn => epics.id, { onDelete: 'set null' }),
  title: text().notNull(),
  description: text().notNull().default(''),
  status: epicStatus().notNull().default('planned'),
  createdById: uuid().references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  index().on(t.projectId, t.status),
  index().on(t.parentId)
])
