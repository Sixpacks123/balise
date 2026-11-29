import { index, pgEnum, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { retroColumns } from '../../../shared/schemas/retros'
import { cycles } from './planning'
import { tasks } from './tasks'
import { users } from './users'
import { workspaces } from './workspaces'

export const retroColumn = pgEnum('retro_column', retroColumns)

export const retroCards = pgTable('retro_cards', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  cycleId: uuid().notNull().references(() => cycles.id, { onDelete: 'cascade' }),
  column: retroColumn().notNull(),
  text: text().notNull(),
  authorId: uuid().references(() => users.id, { onDelete: 'set null' }),
  taskId: uuid().references(() => tasks.id, { onDelete: 'set null' }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  index().on(t.workspaceId, t.cycleId)
])

export const retroVotes = pgTable('retro_votes', {
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  cardId: uuid().notNull().references(() => retroCards.id, { onDelete: 'cascade' }),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' })
}, t => [
  primaryKey({ columns: [t.cardId, t.userId] })
])
