import { sql } from 'drizzle-orm'
import { boolean, index, integer, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { projectKinds } from '../../../shared/schemas/projects'
import { users } from './users'
import type { projectRoles, ReleaseNoteSection } from '../../../shared/schemas/projects'
import { memberRole, workspaces } from './workspaces'

export const projectKind = pgEnum('project_kind', projectKinds)

export const projects = pgTable('projects', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  key: text().notNull(),
  name: text().notNull(),
  description: text().notNull().default(''),
  kind: projectKind().notNull().default('development'),
  taskCounter: integer().notNull().default(0),
  isPrivate: boolean().notNull().default(false),
  /** Filled with sample data to show each view; deleted in one click. */
  isExample: boolean().notNull().default(false),
  leadId: uuid().references(() => users.id, { onDelete: 'set null' }),
  releaseNoteSections: jsonb().$type<ReleaseNoteSection[]>().notNull().default([]),
  archivedAt: timestamp({ withTimezone: true }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  unique().on(t.workspaceId, t.key),
  index().on(t.workspaceId),
  uniqueIndex('projects_one_example').on(t.workspaceId).where(sql`${t.isExample}`)
])

export const guestProjects = pgTable('guest_projects', {
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
  projectId: uuid().notNull().references(() => projects.id, { onDelete: 'cascade' })
}, t => [
  primaryKey({ columns: [t.workspaceId, t.userId, t.projectId] })
])

export const projectMembers = pgTable('project_members', {
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  projectId: uuid().notNull().references(() => projects.id, { onDelete: 'cascade' }),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
  role: memberRole().$type<typeof projectRoles[number]>().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  primaryKey({ columns: [t.projectId, t.userId] }),
  index().on(t.workspaceId, t.userId)
])
