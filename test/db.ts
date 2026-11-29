import { randomUUID } from 'node:crypto'
import { afterAll } from 'vitest'
import { createDb } from '../server/db'
import { members, users, workspaces } from '../server/db/schema'
import type { Role } from '../server/services/access'

export function useTestDb() {
  const { client, db } = createDb(process.env.TEST_DATABASE_URL!)
  afterAll(() => client.end())
  return Object.assign(db, { client })
}

export type TestDb = ReturnType<typeof useTestDb>

export async function createTestUser(db: TestDb) {
  const [user] = await db.insert(users).values({ email: `${randomUUID()}@test.local`, name: 'Test', passwordHash: 'x', emailVerifiedAt: new Date() }).returning()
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
