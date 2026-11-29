import { sql } from 'drizzle-orm'
import { check, date, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { users } from './users'
import { workspaces } from './workspaces'

/** Days off of a member, from startDate to endDate included. */
export const absences = pgTable('absences', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
  startDate: date().notNull(),
  endDate: date().notNull(),
  /** Seen only by the member and the admins: the workspace sees the dates. */
  note: text().notNull().default(''),
  createdById: uuid().references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  index().on(t.workspaceId, t.endDate),
  check('absences_dates', sql`${t.endDate} >= ${t.startDate}`)
])
