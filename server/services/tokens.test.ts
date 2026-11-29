import { and, eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { apiTokens, members } from '../db/schema'
import { createApiToken, listApiTokens, resolveApiToken, revokeApiToken, scopeForMethod } from './tokens'

const db = useTestDb()

describe('api tokens', () => {
  it('resolves a token to its workspace, user and role', async () => {
    const user = await createTestUser(db)
    const workspace = await createTestWorkspace(db, user.id, 'member')
    const { token } = await createApiToken(db, user.id, workspace.id, { name: 'cli', scopes: ['read'] })

    expect(token.startsWith('bal_')).toBe(true)
    expect(await resolveApiToken(db, token)).toMatchObject({ userId: user.id, workspaceId: workspace.id, role: 'member', scopes: ['read'], toolProfile: 'full' })
  })

  it('keeps the tool profile chosen for a token', async () => {
    const user = await createTestUser(db)
    const workspace = await createTestWorkspace(db, user.id)
    const { token } = await createApiToken(db, user.id, workspace.id, { name: 'cursor', scopes: ['read', 'write'], toolProfile: 'developer' })

    expect(await resolveApiToken(db, token)).toMatchObject({ toolProfile: 'developer' })
    expect(await listApiTokens(db, user.id, workspace.id)).toMatchObject([{ name: 'cursor', toolProfile: 'developer' }])
  })

  it('rejects an unknown token', async () => {
    expect(await resolveApiToken(db, 'bal_unknown')).toBeNull()
    expect(await resolveApiToken(db, 'not-a-token')).toBeNull()
  })

  it('rejects the token of a user who left the workspace', async () => {
    const user = await createTestUser(db)
    const workspace = await createTestWorkspace(db, user.id)
    const { token } = await createApiToken(db, user.id, workspace.id, { name: 'cli', scopes: ['read', 'write'] })
    await db.delete(members).where(and(eq(members.workspaceId, workspace.id), eq(members.userId, user.id)))

    expect(await resolveApiToken(db, token)).toBeNull()
  })

  it('refuses a token for a workspace the user is not in', async () => {
    const user = await createTestUser(db)
    const other = await createTestUser(db)
    const workspace = await createTestWorkspace(db, other.id)

    await expect(createApiToken(db, user.id, workspace.id, { name: 'cli', scopes: ['read'] })).rejects.toMatchObject({ status: 404 })
  })

  it('lists and revokes only the user\'s own tokens', async () => {
    const user = await createTestUser(db)
    const other = await createTestUser(db)
    const workspace = await createTestWorkspace(db, user.id)
    await db.insert(members).values({ workspaceId: workspace.id, userId: other.id, role: 'member' })
    const mine = await createApiToken(db, user.id, workspace.id, { name: 'mine', scopes: ['read'] })
    const theirs = await createApiToken(db, other.id, workspace.id, { name: 'theirs', scopes: ['read'] })

    expect((await listApiTokens(db, user.id, workspace.id)).map(t => t.name)).toEqual(['mine'])
    expect((await listApiTokens(db, user.id, workspace.id, { all: true })).map(t => t.name).sort()).toEqual(['mine', 'theirs'])
    await expect(listApiTokens(db, other.id, workspace.id, { all: true })).rejects.toMatchObject({ status: 403 })
    await expect(revokeApiToken(db, other.id, workspace.id, mine.id)).rejects.toMatchObject({ status: 404 })
    await revokeApiToken(db, user.id, workspace.id, mine.id)
    await revokeApiToken(db, user.id, workspace.id, theirs.id)
    expect(await resolveApiToken(db, mine.token)).toBeNull()
    expect(await resolveApiToken(db, theirs.token)).toBeNull()
  })

  it('stops accepting a token after its expiry date', async () => {
    const user = await createTestUser(db)
    const workspace = await createTestWorkspace(db, user.id)
    const token = await createApiToken(db, user.id, workspace.id, { name: 'short', scopes: ['read'], expiresInDays: 30 })
    const forever = await createApiToken(db, user.id, workspace.id, { name: 'forever', scopes: ['read'], expiresInDays: null })

    expect(token.expiresAt!.getTime()).toBeGreaterThan(Date.now() + 29 * 24 * 3600 * 1000)
    expect(forever.expiresAt).toBeNull()
    expect(await resolveApiToken(db, token.token)).not.toBeNull()

    await db.update(apiTokens).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(apiTokens.id, token.id))
    expect(await resolveApiToken(db, token.token)).toBeNull()
    expect(await resolveApiToken(db, forever.token)).not.toBeNull()
  })

  it('maps read methods to the read scope and the rest to write', () => {
    expect(scopeForMethod('GET')).toBe('read')
    expect(scopeForMethod('head')).toBe('read')
    expect(scopeForMethod('POST')).toBe('write')
    expect(scopeForMethod('DELETE')).toBe('write')
  })
})
