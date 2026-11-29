import { type AnyPgColumn, bigint, index, integer, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'
import { projects } from './projects'
import { tasks } from './tasks'
import { users } from './users'
import { workspaces } from './workspaces'

/** A folder is deleted only when empty: its documents and subfolders block the deletion. */
export const documentFolders = pgTable('document_folders', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  projectId: uuid().notNull().references(() => projects.id, { onDelete: 'cascade' }),
  parentId: uuid().references((): AnyPgColumn => documentFolders.id),
  name: text().notNull(),
  createdById: uuid().references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  index().on(t.workspaceId, t.projectId)
])

/** A file of a project, or an attachment of a task. Its content is in its versions. */
export const documents = pgTable('documents', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  projectId: uuid().notNull().references(() => projects.id, { onDelete: 'cascade' }),
  folderId: uuid().references(() => documentFolders.id),
  taskId: uuid().references(() => tasks.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  createdById: uuid().references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  index().on(t.workspaceId, t.projectId),
  index().on(t.taskId)
])

/** The file of a version is stored under <workspace id>/<version id>. */
export const documentVersions = pgTable('document_versions', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  documentId: uuid().notNull().references(() => documents.id, { onDelete: 'cascade' }),
  number: integer().notNull(),
  size: bigint({ mode: 'number' }).notNull(),
  contentType: text().notNull(),
  uploadedById: uuid().references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  unique().on(t.documentId, t.number),
  index().on(t.workspaceId)
])
