import { describe, expect, it } from 'vitest'
import { createTestUser, useTestDb } from '../../test/db'
import { getMemberRole } from './access'
import { createWorkspace, listWorkspacesForUser } from './workspaces'

const db = useTestDb()

describe('workspaces', () => {
  it('makes the creator owner and lists only the user\'s workspaces', async () => {
    const user = await createTestUser(db)
    const other = await createTestUser(db)
    const workspace = await createWorkspace(db, user.id, { name: 'Équipe Produit' })
    await createWorkspace(db, other.id, { name: 'Other' })

    expect(workspace.slug).toMatch(/^equipe-produit-[0-9a-f]{6}$/)
    expect(await getMemberRole(db, workspace.id, user.id)).toBe('owner')
    expect(await listWorkspacesForUser(db, user.id)).toEqual([{ id: workspace.id, name: 'Équipe Produit', slug: workspace.slug, role: 'owner' }])
  })
})
