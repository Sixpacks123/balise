import { index, jsonb, pgTable, primaryKey, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'
import type { ProjectTemplateContent } from '../../../shared/schemas/templates'
import { labels, taskPriority } from './tasks'
import { users } from './users'
import { workspaces } from './workspaces'

export const taskTemplates = pgTable('task_templates', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  titlePrefix: text().notNull().default(''),
  description: text().notNull().default(''),
  priority: taskPriority().notNull().default('none'),
  subtasks: text().array().notNull().default([]),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  unique().on(t.workspaceId, t.name)
])

export const taskTemplateLabels = pgTable('task_template_labels', {
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  templateId: uuid().notNull().references(() => taskTemplates.id, { onDelete: 'cascade' }),
  labelId: uuid().notNull().references(() => labels.id, { onDelete: 'cascade' })
}, t => [
  primaryKey({ columns: [t.templateId, t.labelId] }),
  index().on(t.labelId)
])

/** Labels in `content` are ids of workspace labels; the ones deleted since are left out when the template is used. */
export const projectTemplates = pgTable('project_templates', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  description: text().notNull().default(''),
  content: jsonb().$type<ProjectTemplateContent>().notNull(),
  createdById: uuid().references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  unique().on(t.workspaceId, t.name)
])
