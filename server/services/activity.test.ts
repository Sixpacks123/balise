import { describe, expect, it } from 'vitest'
import { createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { listActivity, logActivity, workspaceChannel } from './activity'
import { addMember, removeMember } from './members'

const db = useTestDb()

describe('activity', () => {
  it('notifies the workspace channel only', async () => {
    const user = await createTestUser(db)
    const workspace = await createTestWorkspace(db, user.id)
    const other = await createTestWorkspace(db, user.id)
    const received: string[] = []
    const otherReceived: string[] = []
    const listener = await db.client.listen(workspaceChannel(workspace.id), payload => received.push(payload))
    const otherListener = await db.client.listen(workspaceChannel(other.id), payload => otherReceived.push(payload))

    const entry = await logActivity(db, { workspaceId: workspace.id, actorId: user.id, entityType: 'workspace', entityId: workspace.id, action: 'renamed' })
    await expect.poll(() => received.length).toBe(1)

    expect(JSON.parse(received[0]!)).toMatchObject({ id: entry.id, entityType: 'workspace', action: 'renamed', actorId: user.id })
    expect(otherReceived).toEqual([])
    await listener.unlisten()
    await otherListener.unlisten()
  })

  it('records member changes and lists them for members only', async () => {
    const owner = await createTestUser(db)
    const newcomer = await createTestUser(db)
    const outsider = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)

    await addMember(db, owner.id, workspace.id, { email: newcomer.email, role: 'member' })
    await removeMember(db, owner.id, workspace.id, newcomer.id)

    const entries = await listActivity(db, owner.id, workspace.id, { limit: 10 })
    expect(entries.map(e => [e.entityType, e.action, e.entityId])).toEqual([
      ['member', 'removed', newcomer.id],
      ['member', 'added', newcomer.id]
    ])
    await expect(listActivity(db, outsider.id, workspace.id, { limit: 10 })).rejects.toMatchObject({ status: 404 })
  })
})
