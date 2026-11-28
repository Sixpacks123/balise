import { eq } from 'drizzle-orm'
import type { Db } from '../db'
import { users } from '../db/schema'

export async function findUserByEmail(db: Db, email: string) {
  return db.query.users.findFirst({ where: eq(users.email, email) })
}

export async function createUser(db: Db, input: { email: string, name: string, passwordHash: string }) {
  const [user] = await db.insert(users).values(input).onConflictDoNothing({ target: users.email }).returning()
  return user ?? null
}
