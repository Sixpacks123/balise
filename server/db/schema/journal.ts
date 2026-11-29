import { date, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'
import { users } from './users'
import { workspaces } from './workspaces'

/** A member's own note for a day of their journal: what the activity log and GitLab do not trace. */
export const journalNotes = pgTable('journal_notes', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
  day: date().notNull(),
  body: text().notNull(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  unique().on(t.workspaceId, t.userId, t.day)
])
