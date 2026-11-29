import type { Locale } from '../../../shared/schemas/locales'
import { sql } from 'drizzle-orm'
import { index, pgEnum, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'
import { gitlabItems } from './gitlab'
import { tasks } from './tasks'
import { sessions, users } from './users'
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

export const notificationKind = pgEnum('notification_kind', ['reminder', 'due', 'review_requested', 'pipeline_failed', 'agent_submitted', 'approval_requested', 'approval_decided', 'webhook_disabled'])

export const notifications = pgTable('notifications', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
  taskId: uuid().references(() => tasks.id, { onDelete: 'cascade' }),
  /** The merge request of a review_requested or pipeline_failed notification */
  gitlabItemId: uuid().references(() => gitlabItems.id, { onDelete: 'cascade' }),
  /** The webhook of a webhook_disabled notification */
  webhookId: uuid().references(() => webhooks.id, { onDelete: 'cascade' }),
  kind: notificationKind().notNull(),
  key: text().notNull(),
  readAt: timestamp({ withTimezone: true }),
  /** Set once the push job has handled it, sent or not */
  pushedAt: timestamp({ withTimezone: true }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  unique().on(t.userId, t.key),
  index().on(t.workspaceId, t.userId, t.createdAt),
  index().on(t.createdAt).where(sql`${t.pushedAt} is null`)
])

/** A browser that receives Web Push notifications, removed with its session */
export const pushSubscriptions = pgTable('push_subscriptions', {
  id: uuid().primaryKey().defaultRandom(),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
  sessionId: uuid().notNull().unique().references(() => sessions.id, { onDelete: 'cascade' }),
  endpoint: text().notNull().unique(),
  p256dh: text().notNull(),
  auth: text().notNull(),
  /** Language of the notification texts */
  locale: text().$type<Locale>().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  index().on(t.userId)
])
