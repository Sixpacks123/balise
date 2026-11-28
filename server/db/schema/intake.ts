import { index, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { tasks } from './tasks'
import { users } from './users'
import { workspaces } from './workspaces'

export const intakeStatus = pgEnum('intake_status', ['pending', 'accepted', 'declined'])

export const intakeRequests = pgTable('intake_requests', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  title: text().notNull(),
  description: text().notNull().default(''),
  status: intakeStatus().notNull().default('pending'),
  createdById: uuid().references(() => users.id, { onDelete: 'set null' }),
  taskId: uuid().references(() => tasks.id, { onDelete: 'set null' }),
  triagedById: uuid().references(() => users.id, { onDelete: 'set null' }),
  triagedAt: timestamp({ withTimezone: true }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  index().on(t.workspaceId, t.status, t.createdAt)
])
