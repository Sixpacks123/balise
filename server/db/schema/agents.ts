import { boolean, date, index, integer, pgEnum, pgTable, primaryKey, timestamp, uuid } from 'drizzle-orm/pg-core'
import { agentAccesses, toolProfiles } from '../../../shared/schemas/agents'
import { users } from './users'
import { workspaces } from './workspaces'

export const agentAccess = pgEnum('agent_access', agentAccesses)

export const toolProfile = pgEnum('tool_profile', toolProfiles)

/** A coding agent is a user of one workspace, without a password, that acts through its API token on behalf of its owner. Its token stops working without an owner. */
export const agents = pgTable('agents', {
  userId: uuid().primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  ownerId: uuid().references(() => users.id, { onDelete: 'set null' }),
  access: agentAccess().notNull().default('contribute'),
  toolProfile: toolProfile().notNull().default('full'),
  allProjects: boolean().notNull().default(true),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  index().on(t.workspaceId)
])

/** MCP tool calls of an agent per day; bytes is the size of the answers, a rough measure of the tokens they cost. */
export const agentUsage = pgTable('agent_usage', {
  agentId: uuid().notNull().references(() => agents.userId, { onDelete: 'cascade' }),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  day: date().notNull(),
  calls: integer().notNull().default(0),
  errors: integer().notNull().default(0),
  bytes: integer().notNull().default(0)
}, t => [
  primaryKey({ columns: [t.agentId, t.day] }),
  index().on(t.workspaceId, t.day)
])
