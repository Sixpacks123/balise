import { describe, expect, it } from 'vitest'
import { createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { getMemberRole, hasRole } from './access'

const db = useTestDb()

describe('access', () => {
  it('orders roles from viewer to owner', () => {
    expect(hasRole('owner', 'admin')).toBe(true)
    expect(hasRole('admin', 'admin')).toBe(true)
    expect(hasRole('member', 'admin')).toBe(false)
    expect(hasRole('viewer', 'member')).toBe(false)
  })

  it('returns the role only within the member\'s workspace', async () => {
    const user = await createTestUser(db)
    const other = await createTestUser(db)
    const workspace = await createTestWorkspace(db, user.id, 'admin')
    const otherWorkspace = await createTestWorkspace(db, other.id)

    expect(await getMemberRole(db, workspace.id, user.id)).toBe('admin')
    expect(await getMemberRole(db, otherWorkspace.id, user.id)).toBeNull()
  })
})
