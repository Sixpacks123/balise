import { doublePrecision, index, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { customFieldTypes, type FieldOption, type FieldValue } from '../../../shared/schemas/fields'
import { projects } from './projects'
import { tasks } from './tasks'
import { workspaces } from './workspaces'

export const customFieldType = pgEnum('custom_field_type', customFieldTypes)

/** A field the admins of a project add to its tasks. */
export const customFields = pgTable('custom_fields', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  projectId: uuid().notNull().references(() => projects.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  type: customFieldType().notNull(),
  /** Choices of a select or multi_select field. */
  options: jsonb().$type<FieldOption[]>().notNull().default([]),
  position: doublePrecision().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  index().on(t.workspaceId, t.projectId)
])

export const taskFieldValues = pgTable('task_field_values', {
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  taskId: uuid().notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  fieldId: uuid().notNull().references(() => customFields.id, { onDelete: 'cascade' }),
  value: jsonb().$type<FieldValue>().notNull()
}, t => [
  primaryKey({ columns: [t.taskId, t.fieldId] }),
  index().on(t.fieldId)
])
