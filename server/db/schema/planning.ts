import { date, index, jsonb, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import type { TableLayout } from '../../../shared/schemas/layouts'
import type { ViewFilter, ViewSort } from '../../../shared/schemas/planning'
import { projects } from './projects'
import { users } from './users'
import { workspaces } from './workspaces'

export const milestones = pgTable('milestones', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  projectId: uuid().notNull().references(() => projects.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  description: text().notNull().default(''),
  targetDate: date(),
  closedAt: timestamp({ withTimezone: true }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  index().on(t.workspaceId, t.projectId)
])

export const cycles = pgTable('cycles', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  projectId: uuid().references(() => projects.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  startDate: date().notNull(),
  endDate: date().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  index().on(t.workspaceId, t.projectId)
])

export const releases = pgTable('releases', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  projectId: uuid().notNull().references(() => projects.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  description: text().notNull().default(''),
  notes: text().notNull().default(''),
  targetDate: date(),
  releasedAt: timestamp({ withTimezone: true }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  index().on(t.workspaceId, t.projectId)
])

export const viewScope = pgEnum('view_scope', ['personal', 'shared'])
export const viewDisplay = pgEnum('view_display', ['list', 'board'])

/** Saved views of the task list: of a project, or of every project when projectId is null. userId is the author. */
export const savedFilters = pgTable('saved_filters', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
  projectId: uuid().references(() => projects.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  scope: viewScope().notNull().default('personal'),
  display: viewDisplay().notNull().default('list'),
  filter: jsonb().$type<ViewFilter>().notNull(),
  sort: jsonb().$type<ViewSort>(),
  layout: jsonb().$type<TableLayout>(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  index().on(t.workspaceId, t.userId, t.projectId),
  index().on(t.workspaceId, t.scope)
])
