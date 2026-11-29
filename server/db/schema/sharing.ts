import { boolean, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { releases } from './planning'
import { projects } from './projects'
import { users } from './users'
import { workspaces } from './workspaces'

/**
 * A read-only public link to the roadmap of a project, or to one of its releases when `releaseId` is set.
 * Only the hash of the secret is kept: the link is shown once, when created or renewed. Revoking deletes the row.
 */
export const shareLinks = pgTable('share_links', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  projectId: uuid().notNull().references(() => projects.id, { onDelete: 'cascade' }),
  releaseId: uuid().references(() => releases.id, { onDelete: 'cascade' }),
  secretHash: text().notNull(),
  passwordHash: text(),
  showNotes: boolean().notNull().default(true),
  expiresAt: timestamp({ withTimezone: true }),
  createdById: uuid().references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  index().on(t.workspaceId, t.projectId)
])
