import { sql } from 'drizzle-orm'
import { index, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'
import type { NotificationChannel, TunableNotificationKind } from '../../../shared/schemas/notifications'
import { intakeRequests } from './intake'
import { gitlabItems } from './gitlab'
import { comments, tasks } from './tasks'
import { users } from './users'
import { webhooks } from './webhooks'
import { workspaces } from './workspaces'

export const reminders = pgTable('reminders', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  taskId: uuid().notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
  remindAt: timestamp({ withTimezone: true }).notNull(),
  sentAt: timestamp({ withTimezone: true }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  index().on(t.remindAt).where(sql`${t.sentAt} is null`),
  index().on(t.workspaceId, t.taskId, t.userId)
])

export const notificationKind = pgEnum('notification_kind', ['reminder', 'due', 'review_requested', 'pipeline_failed', 'agent_submitted', 'approval_requested', 'approval_decided', 'webhook_disabled', 'assigned', 'mentioned', 'commented', 'status_changed', 'intake_decided'])

export const notifications = pgTable('notifications', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
  taskId: uuid().references(() => tasks.id, { onDelete: 'cascade' }),
  /** The merge request of a review_requested or pipeline_failed notification */
  gitlabItemId: uuid().references(() => gitlabItems.id, { onDelete: 'cascade' }),
  /** The webhook of a webhook_disabled notification */
  webhookId: uuid().references(() => webhooks.id, { onDelete: 'cascade' }),
  /** The comment that mentions the user, or that was posted on a followed task */
  commentId: uuid().references(() => comments.id, { onDelete: 'cascade' }),
  intakeRequestId: uuid().references(() => intakeRequests.id, { onDelete: 'cascade' }),
  /** Who caused it, null for GitLab or Balise itself */
  actorId: uuid().references(() => users.id, { onDelete: 'set null' }),
  kind: notificationKind().notNull(),
  key: text().notNull(),
  readAt: timestamp({ withTimezone: true }),
  /** Sent by email, right away or in a digest: never twice */
  emailedAt: timestamp({ withTimezone: true }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  unique().on(t.userId, t.key),
  index().on(t.workspaceId, t.userId, t.createdAt)
])

/** Members following a task: notified of its comments and status changes. */
export const taskWatchers = pgTable('task_watchers', {
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  taskId: uuid().notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  primaryKey({ columns: [t.taskId, t.userId] }),
  index().on(t.workspaceId, t.userId)
])

export const digestFrequency = pgEnum('digest_frequency', ['off', 'daily', 'weekly'])

/** Personal settings, shared by every workspace of the user. A missing row means the defaults. */
export const notificationSettings = pgTable('notification_settings', {
  userId: uuid().primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  digest: digestFrequency().notNull().default('off'),
  locale: text().$type<'en' | 'fr'>().notNull().default('en'),
  /** Channel by kind; a kind left out stays in the app */
  channels: jsonb().$type<Partial<Record<TunableNotificationKind, NotificationChannel>>>().notNull().default({}),
  digestSentAt: timestamp({ withTimezone: true })
})
