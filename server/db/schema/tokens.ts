import { index, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { toolProfile } from './agents'
import { users } from './users'
import { workspaces } from './workspaces'

export const tokenScope = pgEnum('token_scope', ['read', 'write'])

export const apiTokens = pgTable('api_tokens', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  tokenHash: text().notNull().unique(),
  scopes: tokenScope().array().notNull(),
  /** MCP tools offered; an agent's tokens take the agent's profile. */
  toolProfile: toolProfile().notNull().default('full'),
  lastUsedAt: timestamp({ withTimezone: true }),
  expiresAt: timestamp({ withTimezone: true }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  index().on(t.workspaceId)
])
