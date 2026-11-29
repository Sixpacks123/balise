import { index, pgTable, primaryKey, timestamp, uuid } from 'drizzle-orm/pg-core'
import { tasks } from './tasks'
import { users } from './users'
import { workspaces } from './workspaces'

/** The task a person works on now: one per person and workspace. */
export const focusedTasks = pgTable('focused_tasks', {
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
  taskId: uuid().notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  startedAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  primaryKey({ columns: [t.workspaceId, t.userId] }),
  index().on(t.taskId)
])
