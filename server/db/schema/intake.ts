import { boolean, index, pgEnum, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'
import { projects } from './projects'
import { tasks } from './tasks'
import { users } from './users'
import { workspaces } from './workspaces'

export const intakeStatus = pgEnum('intake_status', ['pending', 'accepted', 'declined'])

export const intakeKind = pgEnum('intake_kind', ['bug', 'request', 'question'])

/**
 * A public form sending requests to the triage inbox, for the workspace or one project.
 * The token is the link: meant to be shared, so kept readable for admins, and replaced to revoke it.
 */
export const intakeForms = pgTable('intake_forms', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  projectId: uuid().references(() => projects.id, { onDelete: 'cascade' }),
  token: text().notNull().unique(),
  title: text().notNull(),
  intro: text().notNull().default(''),
  enabled: boolean().notNull().default(true),
  createdById: uuid().references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  unique().on(t.workspaceId, t.projectId).nullsNotDistinct()
])

export const intakeRequests = pgTable('intake_requests', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  title: text().notNull(),
  description: text().notNull().default(''),
  status: intakeStatus().notNull().default('pending'),
  createdById: uuid().references(() => users.id, { onDelete: 'set null' }),
  formId: uuid().references(() => intakeForms.id, { onDelete: 'set null' }),
  kind: intakeKind(),
  contactEmail: text(),
  taskId: uuid().references(() => tasks.id, { onDelete: 'set null' }),
  triagedById: uuid().references(() => users.id, { onDelete: 'set null' }),
  triagedAt: timestamp({ withTimezone: true }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  index().on(t.workspaceId, t.status, t.createdAt)
])
