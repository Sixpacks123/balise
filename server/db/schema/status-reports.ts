import { date, index, jsonb, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { reportWeathers, type ReportContent } from '../../../shared/schemas/status-reports'
import { projects } from './projects'
import { users } from './users'
import { workspaces } from './workspaces'

export const reportWeather = pgEnum('report_weather', reportWeathers)

/** A weekly status report: computed from the tasks while a draft, frozen in `content` once published. */
export const statusReports = pgTable('status_reports', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  projectId: uuid().notNull().references(() => projects.id, { onDelete: 'cascade' }),
  periodStart: date().notNull(),
  periodEnd: date().notNull(),
  weather: reportWeather().notNull(),
  comment: text().notNull().default(''),
  excludedTaskIds: jsonb().$type<string[]>().notNull().default([]),
  content: jsonb().$type<ReportContent>(),
  publishedAt: timestamp({ withTimezone: true }),
  publishedById: uuid().references(() => users.id, { onDelete: 'set null' }),
  createdById: uuid().references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  index().on(t.workspaceId, t.projectId, t.periodEnd)
])
