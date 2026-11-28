import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { createTestUser, useTestDb } from '../../test/db'
import { auditLog, users } from '../db/schema'
import { listAudit, purgeAudit, recordAudit } from './audit'

const db = useTestDb()
const client = { ip: '10.0.0.1', userAgent: 'vitest' }

describe('audit log', () => {
  it('is readable by instance admins only, filtered by actor and action', async () => {
    const admin = await createTestUser(db)
    await db.update(users).set({ isAdmin: true }).where(eq(users.id, admin.id))
    const user = await createTestUser(db)

    await recordAudit(db, { actorId: user.id, action: 'auth.login' }, client)
    await recordAudit(db, { actorId: user.id, action: 'auth.password_changed' }, client)

    await expect(listAudit(db, user.id, { limit: 10 })).rejects.toMatchObject({ status: 403 })
    const entries = await listAudit(db, admin.id, { actorId: user.id, limit: 10 })
    expect(entries.map(e => e.action)).toEqual(['auth.password_changed', 'auth.login'])
    expect(entries[0]).toMatchObject({ actorName: 'Test', ip: '10.0.0.1' })
    expect(await listAudit(db, admin.id, { actorId: user.id, action: 'auth.login', limit: 10 })).toHaveLength(1)
  })

  it('purges entries older than the retention period', async () => {
    const user = await createTestUser(db)
    await recordAudit(db, { actorId: user.id, action: 'auth.login' }, client)
    await recordAudit(db, { actorId: user.id, action: 'auth.logout' }, client)
    await db.update(auditLog).set({ createdAt: new Date(Date.now() - 400 * 24 * 3600 * 1000) }).where(eq(auditLog.action, 'auth.logout'))

    expect(await purgeAudit(db, 365)).toBeGreaterThanOrEqual(1)
    expect((await db.select().from(auditLog).where(eq(auditLog.actorId, user.id))).map(e => e.action)).toEqual(['auth.login'])
  })
})
