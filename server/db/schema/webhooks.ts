import { boolean, index, integer, json, pgEnum, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'
import { users } from './users'
import { workspaces } from './workspaces'

/** An outgoing webhook. `projectIds` empty means every project; the secret is stored encrypted. */
export const webhooks = pgTable('webhooks', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  url: text().notNull(),
  events: text().array().notNull(),
  projectIds: uuid().array().notNull().default([]),
  secretEncrypted: text().notNull(),
  enabled: boolean().notNull().default(true),
  /** Deliveries failed after every retry, in a row */
  failureCount: integer().notNull().default(0),
  disabledReason: text(),
  /** Activity up to this time has been turned into deliveries */
  cursorAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  createdById: uuid().references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  index().on(t.workspaceId)
])

export const webhookDeliveryStatus = pgEnum('webhook_delivery_status', ['pending', 'success', 'failed'])

export const webhookDeliveries = pgTable('webhook_deliveries', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  webhookId: uuid().notNull().references(() => webhooks.id, { onDelete: 'cascade' }),
  event: text().notNull(),
  /** The activity entry the event comes from, null for a test */
  activityId: uuid(),
  /** json rather than jsonb, to keep the key order of the body that is signed and sent */
  payload: json().$type<Record<string, unknown>>().notNull(),
  status: webhookDeliveryStatus().notNull().default('pending'),
  attempts: integer().notNull().default(0),
  nextAttemptAt: timestamp({ withTimezone: true }),
  responseStatus: integer(),
  durationMs: integer(),
  error: text(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  deliveredAt: timestamp({ withTimezone: true })
}, t => [
  unique().on(t.webhookId, t.activityId, t.event),
  index().on(t.status, t.nextAttemptAt),
  index().on(t.webhookId, t.createdAt)
])
