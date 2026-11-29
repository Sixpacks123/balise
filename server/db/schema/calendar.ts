import { index, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'
import type { CalendarContent } from '../../../shared/schemas/calendar'
import type { Locale } from '../../../shared/schemas/locales'
import { projects } from './projects'
import { users } from './users'
import { workspaces } from './workspaces'

/** A personal iCal URL: the user's own feed (no project) or the planning of one project. */
export const calendarFeeds = pgTable('calendar_feeds', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
  projectId: uuid().references(() => projects.id, { onDelete: 'cascade' }),
  tokenHash: text().notNull().unique(),
  include: text().array().$type<CalendarContent[]>().notNull(),
  locale: text().$type<Locale>().notNull().default('en'),
  lastUsedAt: timestamp({ withTimezone: true }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  unique().on(t.workspaceId, t.userId, t.projectId).nullsNotDistinct(),
  index().on(t.userId)
])
