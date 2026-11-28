import { index, integer, pgEnum, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'
import { projects } from './projects'
import { tasks } from './tasks'
import { workspaces } from './workspaces'

export const gitlabLinks = pgTable('gitlab_links', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  projectId: uuid().notNull().unique().references(() => projects.id, { onDelete: 'cascade' }),
  gitlabProjectId: integer().notNull(),
  path: text().notNull(),
  webUrl: text().notNull(),
  lastSyncedAt: timestamp({ withTimezone: true }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  index().on(t.gitlabProjectId)
])

export const gitlabItemKind = pgEnum('gitlab_item_kind', ['issue', 'merge_request', 'pipeline', 'tag', 'release'])

export const gitlabItems = pgTable('gitlab_items', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  linkId: uuid().notNull().references(() => gitlabLinks.id, { onDelete: 'cascade' }),
  kind: gitlabItemKind().notNull(),
  externalId: text().notNull(),
  title: text().notNull(),
  state: text().notNull(),
  url: text().notNull(),
  ref: text(),
  author: text(),
  taskId: uuid().references(() => tasks.id, { onDelete: 'set null' }),
  updatedAt: timestamp({ withTimezone: true }).notNull()
}, t => [
  unique().on(t.linkId, t.kind, t.externalId),
  index().on(t.workspaceId, t.taskId)
])
