import { index, integer, pgEnum, pgTable, primaryKey, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'
import { projectKinds } from '../../../shared/schemas/projects'
import { users } from './users'
import { workspaces } from './workspaces'

export const projectKind = pgEnum('project_kind', projectKinds)

export const projects = pgTable('projects', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  key: text().notNull(),
  name: text().notNull(),
  description: text().notNull().default(''),
  kind: projectKind().notNull().default('development'),
  taskCounter: integer().notNull().default(0),
  archivedAt: timestamp({ withTimezone: true }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  unique().on(t.workspaceId, t.key),
  index().on(t.workspaceId)
])

export const guestProjects = pgTable('guest_projects', {
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
  projectId: uuid().notNull().references(() => projects.id, { onDelete: 'cascade' })
}, t => [
  primaryKey({ columns: [t.workspaceId, t.userId, t.projectId] })
])
