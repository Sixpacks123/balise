import { sql } from 'drizzle-orm'
import { type AnyPgColumn, date, doublePrecision, index, integer, pgEnum, pgTable, primaryKey, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'
import type { labelColors } from '../../../shared/schemas/tasks'
import { epics } from './epics'
import { cycles, milestones, releases } from './planning'
import { projects } from './projects'
import { users } from './users'
import { workspaces } from './workspaces'

export const taskStatus = pgEnum('task_status', ['backlog', 'todo', 'in_progress', 'in_review', 'done', 'canceled'])
export const taskPriority = pgEnum('task_priority', ['none', 'low', 'medium', 'high', 'urgent'])
export const taskRecurrence = pgEnum('task_recurrence', ['daily', 'weekly', 'monthly'])

/** Statuses of a project. A null name shows the translated name of its category. */
export const projectStatuses = pgTable('project_statuses', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  projectId: uuid().notNull().references(() => projects.id, { onDelete: 'cascade' }),
  name: text(),
  category: taskStatus().notNull(),
  color: text().$type<typeof labelColors[number]>().notNull(),
  position: doublePrecision().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  index().on(t.workspaceId, t.projectId)
])

export const tasks = pgTable('tasks', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  projectId: uuid().notNull().references(() => projects.id, { onDelete: 'cascade' }),
  number: integer().notNull(),
  parentId: uuid().references((): AnyPgColumn => tasks.id, { onDelete: 'set null' }),
  title: text().notNull(),
  description: text().notNull().default(''),
  /** Category of statusId, kept in sync by the services. */
  status: taskStatus().notNull().default('todo'),
  statusId: uuid().notNull().references(() => projectStatuses.id),
  priority: taskPriority().notNull().default('none'),
  assigneeId: uuid().references(() => users.id, { onDelete: 'set null' }),
  milestoneId: uuid().references(() => milestones.id, { onDelete: 'set null' }),
  cycleId: uuid().references(() => cycles.id, { onDelete: 'set null' }),
  epicId: uuid().references(() => epics.id, { onDelete: 'set null' }),
  dueDate: date(),
  recurrence: taskRecurrence(),
  position: doublePrecision().notNull().default(0),
  createdById: uuid().references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  unique().on(t.projectId, t.number),
  index().on(t.workspaceId, t.projectId, t.status),
  index().on(t.workspaceId, t.assigneeId),
  index().on(t.parentId),
  index().on(t.epicId),
  index().on(t.statusId),
  index('tasks_search_idx').using('gin', sql`to_tsvector('simple', ${t.title} || ' ' || ${t.description})`)
])

export const labels = pgTable('labels', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  color: text().$type<typeof labelColors[number]>().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  unique().on(t.workspaceId, t.name)
])

export const taskLabels = pgTable('task_labels', {
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  taskId: uuid().notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  labelId: uuid().notNull().references(() => labels.id, { onDelete: 'cascade' })
}, t => [
  primaryKey({ columns: [t.taskId, t.labelId] }),
  index().on(t.labelId)
])

export const taskReleases = pgTable('task_releases', {
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  taskId: uuid().notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  releaseId: uuid().notNull().references(() => releases.id, { onDelete: 'cascade' })
}, t => [
  primaryKey({ columns: [t.taskId, t.releaseId] }),
  index().on(t.releaseId)
])

export const comments = pgTable('comments', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  taskId: uuid().notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  authorId: uuid().references(() => users.id, { onDelete: 'set null' }),
  body: text().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  index().on(t.taskId, t.createdAt)
])

/** The latest handoff of a task, replaced by each new one; the earlier ones stay in the comments of submit_task. */
export const taskHandoffs = pgTable('task_handoffs', {
  taskId: uuid().primaryKey().references(() => tasks.id, { onDelete: 'cascade' }),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  authorId: uuid().references(() => users.id, { onDelete: 'set null' }),
  done: text().array().notNull().default(sql`'{}'::text[]`),
  files: text().array().notNull().default(sql`'{}'::text[]`),
  remaining: text().array().notNull().default(sql`'{}'::text[]`),
  risks: text().array().notNull().default(sql`'{}'::text[]`),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow()
})

export const taskDependencies = pgTable('task_dependencies', {
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  blockerId: uuid().notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  blockedId: uuid().notNull().references(() => tasks.id, { onDelete: 'cascade' })
}, t => [
  primaryKey({ columns: [t.blockerId, t.blockedId] }),
  index().on(t.blockedId)
])

export const taskRelationKind = pgEnum('task_relation_kind', ['related', 'duplicate'])

/**
 * related: symmetric, stored once with taskId < relatedId.
 * duplicate: taskId is a duplicate of relatedId, the original.
 */
export const taskRelations = pgTable('task_relations', {
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  taskId: uuid().notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  relatedId: uuid().notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  kind: taskRelationKind().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  primaryKey({ columns: [t.taskId, t.relatedId] }),
  index().on(t.relatedId)
])

export const epicLabels = pgTable('epic_labels', {
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  epicId: uuid().notNull().references(() => epics.id, { onDelete: 'cascade' }),
  labelId: uuid().notNull().references(() => labels.id, { onDelete: 'cascade' })
}, t => [
  primaryKey({ columns: [t.epicId, t.labelId] }),
  index().on(t.labelId)
])
