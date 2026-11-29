import { jsonb, pgTable, timestamp, unique, uuid } from 'drizzle-orm/pg-core'
import type { TableLayout } from '../../../shared/schemas/layouts'
import { projects } from './projects'
import { users } from './users'
import { workspaces } from './workspaces'

/** Personal layout of a task table: of a project, or of the workspace list when projectId is null. */
export const tableLayouts = pgTable('table_layouts', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
  projectId: uuid().references(() => projects.id, { onDelete: 'cascade' }),
  layout: jsonb().$type<TableLayout>().notNull(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  unique().on(t.workspaceId, t.userId, t.projectId).nullsNotDistinct()
])
