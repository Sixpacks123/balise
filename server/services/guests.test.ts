import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import type { CreateTaskInput } from '#shared/schemas/tasks'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { users } from '../db/schema'
import { listActivity } from './activity'
import { addComment, listComments } from './comments'
import { acceptInvitation, inviteMember } from './invitations'
import { addMember, listMembers, setGuestProjects, updateMemberRole } from './members'
import { getOverview } from './overview'
import { createMilestone, listMilestones } from './planning'
import { createProject, getProjectByKey, listProjects } from './projects'
import { createTask, getTaskByRef, listTasks, updateTask } from './tasks'

const db = useTestDb()

const taskBase: Omit<CreateTaskInput, 'projectId' | 'title'> = { parentId: null, description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: [] }

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const shared = await createProject(db, owner.id, workspace.id, { key: 'SHR', name: 'Shared', description: '' })
  const hidden = await createProject(db, owner.id, workspace.id, { key: 'HID', name: 'Hidden', description: '' })
  const sharedTask = await createTask(db, owner.id, workspace.id, { ...taskBase, projectId: shared.id, title: 'Visible' })
  const hiddenTask = await createTask(db, owner.id, workspace.id, { ...taskBase, projectId: hidden.id, title: 'Secret' })
  await createMilestone(db, owner.id, workspace.id, { projectId: hidden.id, name: 'Secret milestone', description: '', targetDate: null })
  const guest = await addTestMember(db, workspace.id, 'guest')
  await setGuestProjects(db, owner.id, workspace.id, guest.id, [shared.id])
  return { owner, workspace, shared, hidden, sharedTask, hiddenTask, guest }
}

describe('guests', () => {
  it('only see the projects they were given', async () => {
    const { workspace, shared, hiddenTask, sharedTask, guest } = await setup()

    expect((await listProjects(db, guest.id, workspace.id)).map(p => p.key)).toEqual(['SHR'])
    await expect(getProjectByKey(db, guest.id, workspace.id, 'HID')).rejects.toMatchObject({ status: 404 })
    expect((await listTasks(db, guest.id, workspace.id, { limit: 100 })).map(t => t.ref)).toEqual([sharedTask.ref])
    await expect(getTaskByRef(db, guest.id, workspace.id, hiddenTask.ref)).rejects.toMatchObject({ status: 404 })
    expect(await listMilestones(db, guest.id, workspace.id)).toEqual([])
    expect((await getTaskByRef(db, guest.id, workspace.id, sharedTask.ref)).projectId).toBe(shared.id)
  })

  it('do not see dependencies on hidden projects', async () => {
    const { owner, workspace, sharedTask, hiddenTask, guest } = await setup()
    await updateTask(db, owner.id, workspace.id, sharedTask.id, { blockedByIds: [hiddenTask.id] })

    expect((await getTaskByRef(db, owner.id, workspace.id, sharedTask.ref)).blockedBy).toHaveLength(1)
    expect((await getTaskByRef(db, guest.id, workspace.id, sharedTask.ref)).blockedBy).toEqual([])
  })

  it('comment visible tasks but cannot edit them', async () => {
    const { workspace, sharedTask, hiddenTask, guest } = await setup()

    await addComment(db, guest.id, workspace.id, sharedTask.id, 'Looks good')
    expect(await listComments(db, guest.id, workspace.id, sharedTask.id)).toEqual([expect.objectContaining({ body: 'Looks good' })])
    await expect(addComment(db, guest.id, workspace.id, hiddenTask.id, 'Hi')).rejects.toMatchObject({ status: 404 })
    await expect(updateTask(db, guest.id, workspace.id, sharedTask.id, { title: 'Changed' })).rejects.toMatchObject({ status: 403 })
  })

  it('cannot read the workspace activity', async () => {
    const { workspace, guest } = await setup()
    await expect(listActivity(db, guest.id, workspace.id, { limit: 10 })).rejects.toMatchObject({ status: 403 })
  })

  it('read the history of visible tasks only', async () => {
    const { workspace, sharedTask, hiddenTask, guest } = await setup()
    expect((await listActivity(db, guest.id, workspace.id, { limit: 10, taskId: sharedTask.id })).map(e => e.action)).toEqual(['created'])
    await expect(listActivity(db, guest.id, workspace.id, { limit: 10, taskId: hiddenTask.id })).rejects.toMatchObject({ status: 404 })
  })

  it('can only be assigned to tasks of their projects', async () => {
    const { owner, workspace, sharedTask, hiddenTask, guest } = await setup()

    await expect(updateTask(db, owner.id, workspace.id, hiddenTask.id, { assigneeId: guest.id })).rejects.toMatchObject({ status: 400 })
    await updateTask(db, owner.id, workspace.id, sharedTask.id, { assigneeId: guest.id })
    expect((await getOverview(db, guest.id)).openTasks.map(t => t.ref)).toEqual([sharedTask.ref])
  })

  it('are limited to projects only while guests', async () => {
    const { owner, workspace, shared, guest } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')

    await expect(setGuestProjects(db, owner.id, workspace.id, member.id, [shared.id])).rejects.toMatchObject({ status: 400 })
    await expect(setGuestProjects(db, member.id, workspace.id, guest.id, [])).rejects.toMatchObject({ status: 403 })
    expect((await listMembers(db, owner.id, workspace.id)).find(m => m.userId === guest.id)?.projectIds).toEqual([shared.id])

    await updateMemberRole(db, owner.id, workspace.id, guest.id, 'viewer')
    expect(await listProjects(db, guest.id, workspace.id)).toHaveLength(2)
    await updateMemberRole(db, owner.id, workspace.id, guest.id, 'guest')
    expect(await listProjects(db, guest.id, workspace.id)).toEqual([])
  })

  it('get their projects from the invitation or when added', async () => {
    const { owner, workspace, shared } = await setup()
    const email = `${randomUUID()}@test.local`

    await expect(inviteMember(db, owner.id, workspace.id, { email, role: 'member', projectIds: [shared.id] })).rejects.toMatchObject({ status: 400 })
    await expect(inviteMember(db, owner.id, workspace.id, { email, role: 'guest', projectIds: [randomUUID()] })).rejects.toMatchObject({ status: 400 })
    const result = await inviteMember(db, owner.id, workspace.id, { email, role: 'guest', projectIds: [shared.id] })
    if (!result.invited) throw new Error('expected an invitation')
    const [invited] = await db.insert(users).values({ email, name: 'Client', passwordHash: 'x' }).returning()
    await acceptInvitation(db, invited!.id, result.token)
    expect((await listProjects(db, invited!.id, workspace.id)).map(p => p.key)).toEqual(['SHR'])

    const existing = await createTestUser(db)
    await addMember(db, owner.id, workspace.id, { email: existing.email, role: 'guest', projectIds: [shared.id] })
    expect((await listProjects(db, existing.id, workspace.id)).map(p => p.key)).toEqual(['SHR'])
  })
})
