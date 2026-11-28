import { and, eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { members } from '../db/schema'
import { createApiToken, resolveApiToken, scopeForMethod } from './tokens'

const db = useTestDb()

describe('api tokens', () => {
  it('resolves a token to its workspace, user and role', async () => {
    const user = await createTestUser(db)
    const workspace = await createTestWorkspace(db, user.id, 'member')
    const { token } = await createApiToken(db, { workspaceId: workspace.id, userId: user.id, name: 'cli', scopes: ['read'] })

    expect(token.startsWith('bal_')).toBe(true)
    expect(await resolveApiToken(db, token)).toMatchObject({ userId: user.id, workspaceId: workspace.id, role: 'member', scopes: ['read'] })
  })

  it('rejects an unknown token', async () => {
    expect(await resolveApiToken(db, 'bal_unknown')).toBeNull()
    expect(await resolveApiToken(db, 'not-a-token')).toBeNull()
  })

  it('rejects the token of a user who left the workspace', async () => {
    const user = await createTestUser(db)
    const workspace = await createTestWorkspace(db, user.id)
    const { token } = await createApiToken(db, { workspaceId: workspace.id, userId: user.id, name: 'cli', scopes: ['read', 'write'] })
    await db.delete(members).where(and(eq(members.workspaceId, workspace.id), eq(members.userId, user.id)))

    expect(await resolveApiToken(db, token)).toBeNull()
  })

  it('maps read methods to the read scope and the rest to write', () => {
    expect(scopeForMethod('GET')).toBe('read')
    expect(scopeForMethod('head')).toBe('read')
    expect(scopeForMethod('POST')).toBe('write')
    expect(scopeForMethod('DELETE')).toBe('write')
  })
})
