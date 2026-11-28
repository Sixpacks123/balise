import { index, integer, pgEnum, pgTable, primaryKey, timestamp, unique, uuid } from 'drizzle-orm/pg-core'
import { users } from './users'
import { workspaces } from './workspaces'

export const favoriteKind = pgEnum('favorite_kind', ['project', 'task', 'saved_filter'])
export const recentKind = pgEnum('recent_kind', ['project', 'task'])

/** Personal shortcuts. itemId points to a project, task or saved filter, checked when read. */
export const favorites = pgTable('favorites', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind: favoriteKind().notNull(),
  itemId: uuid().notNull(),
  position: integer().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  unique().on(t.workspaceId, t.userId, t.kind, t.itemId),
  index().on(t.workspaceId, t.userId, t.position)
])

export const recentItems = pgTable('recent_items', {
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind: recentKind().notNull(),
  itemId: uuid().notNull(),
  viewedAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  primaryKey({ columns: [t.workspaceId, t.userId, t.kind, t.itemId] }),
  index().on(t.workspaceId, t.userId, t.viewedAt)
])
