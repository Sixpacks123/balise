import { sql } from 'drizzle-orm'
import { type AnyPgColumn, date, index, pgEnum, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { decisionStatuses, riskLevels, riskStatuses } from '../../../shared/schemas/registers'
import { milestones, releases } from './planning'
import { projects } from './projects'
import { tasks } from './tasks'
import { users } from './users'
import { workspaces } from './workspaces'

export const riskLevel = pgEnum('risk_level', riskLevels)
export const riskStatus = pgEnum('risk_status', riskStatuses)
export const decisionStatus = pgEnum('decision_status', decisionStatuses)

export const risks = pgTable('risks', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  projectId: uuid().notNull().references(() => projects.id, { onDelete: 'cascade' }),
  title: text().notNull(),
  description: text().notNull().default(''),
  probability: riskLevel().notNull().default('medium'),
  impact: riskLevel().notNull().default('medium'),
  ownerId: uuid().references(() => users.id, { onDelete: 'set null' }),
  mitigation: text().notNull().default(''),
  mitigationTaskId: uuid().references(() => tasks.id, { onDelete: 'set null' }),
  status: riskStatus().notNull().default('open'),
  reviewDate: date(),
  milestoneId: uuid().references(() => milestones.id, { onDelete: 'set null' }),
  releaseId: uuid().references(() => releases.id, { onDelete: 'set null' }),
  createdById: uuid().references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  index().on(t.workspaceId, t.projectId)
])

export const decisions = pgTable('decisions', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  projectId: uuid().notNull().references(() => projects.id, { onDelete: 'cascade' }),
  title: text().notNull(),
  context: text().notNull().default(''),
  decision: text().notNull().default(''),
  decidedOn: date(),
  deciderId: uuid().references(() => users.id, { onDelete: 'set null' }),
  status: decisionStatus().notNull().default('proposed'),
  supersededById: uuid().references((): AnyPgColumn => decisions.id, { onDelete: 'set null' }),
  createdById: uuid().references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  index().on(t.workspaceId, t.projectId),
  index('decisions_search_idx').using('gin', sql`to_tsvector('simple', ${t.title} || ' ' || ${t.context} || ' ' || ${t.decision})`)
])

export const decisionTasks = pgTable('decision_tasks', {
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  decisionId: uuid().notNull().references(() => decisions.id, { onDelete: 'cascade' }),
  taskId: uuid().notNull().references(() => tasks.id, { onDelete: 'cascade' })
}, t => [
  primaryKey({ columns: [t.decisionId, t.taskId] }),
  index().on(t.taskId)
])
