import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import type { CreateTaskInput } from '#shared/schemas/tasks'
import { createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { activityLog } from '../db/schema'
import { listActivity, logActivities, logActivity, workspaceChannel } from './activity'
import { addMember, removeMember } from './members'
import { createProject } from './projects'
import { createTask, updateTask } from './tasks'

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

  it('logs many entries with a single event', async () => {
    const user = await createTestUser(db)
    const workspace = await createTestWorkspace(db, user.id)
    const received: string[] = []
    const listener = await db.client.listen(workspaceChannel(workspace.id), payload => received.push(payload))
    const entries = Array.from({ length: 1200 }, () => ({ workspaceId: workspace.id, actorId: user.id, entityType: 'label', entityId: randomUUID(), action: 'created' }))

    await db.transaction(tx => logActivities(tx, entries, { entityType: 'label', entityId: workspace.id, action: 'imported' }))
    await db.transaction(tx => logActivities(tx, [], { entityType: 'label', entityId: workspace.id, action: 'imported' }))

    await expect.poll(() => received.length).toBe(1)
    expect(JSON.parse(received[0]!)).toMatchObject({ entityType: 'label', entityId: workspace.id, action: 'imported', actorId: user.id })
    const logged = await db.select().from(activityLog).where(eq(activityLog.workspaceId, workspace.id))
    expect(logged.filter(entry => entry.action === 'created')).toHaveLength(1200)
    await listener.unlisten()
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

  it('lists the history of one task', async () => {
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    const project = await createProject(db, owner.id, workspace.id, { key: 'ACT', name: 'Activity', description: '' })
    const input: Omit<CreateTaskInput, 'title'> = { projectId: project.id, parentId: null, description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: [] }
    const task = await createTask(db, owner.id, workspace.id, { ...input, title: 'Tracked' })
    await createTask(db, owner.id, workspace.id, { ...input, title: 'Other' })
    await updateTask(db, owner.id, workspace.id, task.id, { status: 'in_progress' })

    const entries = await listActivity(db, owner.id, workspace.id, { limit: 10, taskId: task.id })
    expect(entries.map(e => [e.action, e.data.status])).toEqual([
      ['updated', 'in_progress'],
      ['created', undefined]
    ])
  })
})
