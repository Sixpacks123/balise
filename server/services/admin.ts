import { and, asc, eq, ne } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { Db } from '../db'
import { instanceSettings, sessions, users } from '../db/schema'
import { listSessions, revokeSessions } from './sessions'

export type RegistrationMode = typeof instanceSettings.$inferSelect.registration

export async function requireInstanceAdmin(db: Db, userId: string) {
  const user = await db.query.users.findFirst({ columns: { isAdmin: true, disabledAt: true }, where: eq(users.id, userId) })
  if (!user?.isAdmin || user.disabledAt) {
    throw createError({ status: 403, message: 'Requires instance admin' })
  }
}

export async function getRegistrationMode(db: Db): Promise<RegistrationMode> {
  const settings = await db.query.instanceSettings.findFirst()
  return settings?.registration ?? 'open'
}

export async function setRegistrationMode(db: Db, actorId: string, registration: RegistrationMode) {
  await requireInstanceAdmin(db, actorId)
  await db.insert(instanceSettings).values({ id: 1, registration }).onConflictDoUpdate({ target: instanceSettings.id, set: { registration } })
  return { registration }
}

const userColumns = { id: users.id, name: users.name, email: users.email, isAdmin: users.isAdmin, disabledAt: users.disabledAt, createdAt: users.createdAt }

export async function listUsers(db: Db, actorId: string) {
  await requireInstanceAdmin(db, actorId)
  return db.select(userColumns).from(users).orderBy(asc(users.name))
}

export async function updateUser(db: Db, actorId: string, userId: string, input: { disabled?: boolean, isAdmin?: boolean }) {
  await requireInstanceAdmin(db, actorId)
  if (userId === actorId) {
    throw createError({ status: 409, message: 'You cannot change your own account here' })
  }
  const changes: Partial<typeof users.$inferInsert> = {}
  if (input.disabled !== undefined) {
    changes.disabledAt = input.disabled ? new Date() : null
  }
  if (input.isAdmin !== undefined) {
    changes.isAdmin = input.isAdmin
  }
  const user = await db.transaction(async (tx) => {
    const [row] = await tx.update(users).set(changes).where(and(eq(users.id, userId), ne(users.id, actorId))).returning(userColumns)
    if (row && input.disabled) {
      await tx.delete(sessions).where(eq(sessions.userId, userId))
    }
    return row
  })
  if (!user) {
    throw createError({ status: 404, message: 'User not found' })
  }
  return user
}

export async function listUserSessions(db: Db, actorId: string, userId: string) {
  await requireInstanceAdmin(db, actorId)
  return listSessions(db, userId)
}

export async function revokeUserSessions(db: Db, actorId: string, userId: string) {
  await requireInstanceAdmin(db, actorId)
  return { revoked: await revokeSessions(db, userId) }
}
