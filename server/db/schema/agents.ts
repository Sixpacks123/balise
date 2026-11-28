import { boolean, index, pgEnum, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core'
import { agentAccesses } from '../../../shared/schemas/agents'
import { users } from './users'
import { workspaces } from './workspaces'

export const agentAccess = pgEnum('agent_access', agentAccesses)

/** A coding agent is a user of one workspace, without a password, that acts through its API token on behalf of its owner. Its token stops working without an owner. */
export const agents = pgTable('agents', {
  userId: uuid().primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  ownerId: uuid().references(() => users.id, { onDelete: 'set null' }),
  access: agentAccess().notNull().default('contribute'),
  allProjects: boolean().notNull().default(true),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  index().on(t.workspaceId)
])
