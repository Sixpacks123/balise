import { boolean, index, pgEnum, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { approvalDecisions, approvalModes, approvalStatuses } from '../../../shared/schemas/approvals'
import { tasks } from './tasks'
import { users } from './users'
import { workspaces } from './workspaces'

export const approvalMode = pgEnum('approval_mode', approvalModes)
export const approvalStatus = pgEnum('approval_status', approvalStatuses)
export const approvalDecision = pgEnum('approval_decision', approvalDecisions)

/** A request to approve a task. Requests are kept: a new request follows a canceled, rejected or outdated one. */
export const approvals = pgTable('approvals', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  taskId: uuid().notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  requestedById: uuid().references(() => users.id, { onDelete: 'set null' }),
  message: text().notNull().default(''),
  mode: approvalMode().notNull(),
  restartOnChange: boolean().notNull().default(false),
  status: approvalStatus().notNull().default('pending'),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp({ withTimezone: true })
}, t => [
  index().on(t.workspaceId, t.taskId, t.createdAt)
])

/** Each approver decides once; a decision is never changed. */
export const approvalReviewers = pgTable('approval_reviewers', {
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  approvalId: uuid().notNull().references(() => approvals.id, { onDelete: 'cascade' }),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
  decision: approvalDecision(),
  comment: text().notNull().default(''),
  decidedAt: timestamp({ withTimezone: true })
}, t => [
  primaryKey({ columns: [t.approvalId, t.userId] }),
  index().on(t.workspaceId, t.userId)
])
