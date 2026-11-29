import { index, integer, jsonb, pgTable, primaryKey, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'
import { projects } from './projects'
import { tasks } from './tasks'
import { users } from './users'
import { workspaces } from './workspaces'

export const meetings = pgTable('meetings', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  projectId: uuid().notNull().references(() => projects.id, { onDelete: 'cascade' }),
  title: text().notNull(),
  startsAt: timestamp({ withTimezone: true }).notNull(),
  durationMinutes: integer().notNull().default(60),
  location: text().notNull().default(''),
  agenda: jsonb().$type<string[]>().notNull().default([]),
  notes: text().notNull().default(''),
  /** Names of participants without an account */
  guests: jsonb().$type<string[]>().notNull().default([]),
  createdById: uuid().references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  index().on(t.workspaceId, t.projectId, t.startsAt),
  index().on(t.startsAt)
])

export const meetingParticipants = pgTable('meeting_participants', {
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  meetingId: uuid().notNull().references(() => meetings.id, { onDelete: 'cascade' }),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' })
}, t => [
  primaryKey({ columns: [t.meetingId, t.userId] }),
  index().on(t.workspaceId, t.userId)
])

/** Action lines of the notes already turned into tasks, so that saving the notes again creates no duplicate. */
export const meetingActions = pgTable('meeting_actions', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  meetingId: uuid().notNull().references(() => meetings.id, { onDelete: 'cascade' }),
  text: text().notNull(),
  taskId: uuid().references(() => tasks.id, { onDelete: 'set null' }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  unique().on(t.meetingId, t.text),
  index().on(t.taskId)
])
