import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll } from 'vitest'
import { createDb } from '../server/db'
import { members, users, workspaces } from '../server/db/schema'
import type { Role } from '../server/services/access'

export function useTestDb() {
  const { client, db } = createDb(process.env.TEST_DATABASE_URL!)
  afterAll(() => client.end())
  return Object.assign(db, { client })
}

export type TestDb = ReturnType<typeof useTestDb>

/**
 * Instance settings are one row shared by every test file, and files run in parallel:
 * a file that changes them holds this lock, so that two of them never run at the same time.
 */
export function lockInstanceSettings(db: TestDb) {
  let connection: Awaited<ReturnType<TestDb['client']['reserve']>>
  beforeAll(async () => {
    connection = await db.client.reserve()
    await connection`select pg_advisory_lock(1)`
  })
  afterAll(async () => {
    await connection`select pg_advisory_unlock(1)`
    connection.release()
  })
}

export async function createTestUser(db: TestDb) {
  const [user] = await db.insert(users).values({ email: `${randomUUID()}@test.local`, name: 'Test', passwordHash: 'x' }).returning()
  return user!
}

export async function createTestWorkspace(db: TestDb, userId: string, role: Role = 'owner') {
  const [workspace] = await db.insert(workspaces).values({ name: 'Test', slug: randomUUID() }).returning()
  await db.insert(members).values({ workspaceId: workspace!.id, userId, role })
  return workspace!
}

export async function addTestMember(db: TestDb, workspaceId: string, role: Role) {
  const user = await createTestUser(db)
  await db.insert(members).values({ workspaceId, userId: user.id, role })
  return user
}
