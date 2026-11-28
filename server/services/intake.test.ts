import { describe, expect, it } from 'vitest'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { acceptIntakeRequest, createIntakeRequest, declineIntakeRequest, listIntakeRequests } from './intake'
import { createProject } from './projects'
import { getTaskByRef } from './tasks'

const db = useTestDb()

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'BAL', name: 'Balise', description: '' })
  return { owner, workspace, project }
}

describe('intake', () => {
  it('turns an accepted request into a task of the chosen project', async () => {
    const { owner, workspace, project } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    const request = await createIntakeRequest(db, member.id, workspace.id, { title: 'Export to PDF', description: 'For the monthly report' })
    expect(request).toMatchObject({ status: 'pending', authorName: 'Test', taskRef: null })

    const accepted = await acceptIntakeRequest(db, owner.id, workspace.id, request.id, { projectId: project.id, status: 'backlog', priority: 'high', assigneeId: member.id })
    expect(accepted).toMatchObject({ status: 'accepted', taskRef: 'BAL-1', triagedAt: expect.any(Date) })
    expect(await listIntakeRequests(db, owner.id, workspace.id, { status: 'pending' })).toEqual([])
    expect(await listIntakeRequests(db, owner.id, workspace.id, { status: 'accepted' })).toMatchObject([{ id: request.id }])

    expect(await getTaskByRef(db, owner.id, workspace.id, 'BAL-1')).toMatchObject({ title: 'Export to PDF', description: 'For the monthly report', status: 'backlog', priority: 'high', assigneeId: member.id })
  })

  it('triages a request only once', async () => {
    const { owner, workspace, project } = await setup()
    const request = await createIntakeRequest(db, owner.id, workspace.id, { title: 'Dark mode', description: '' })

    expect(await declineIntakeRequest(db, owner.id, workspace.id, request.id)).toMatchObject({ status: 'declined' })
    await expect(acceptIntakeRequest(db, owner.id, workspace.id, request.id, { projectId: project.id, status: 'todo', priority: 'none', assigneeId: null })).rejects.toMatchObject({ status: 409 })
    await expect(declineIntakeRequest(db, owner.id, workspace.id, request.id)).rejects.toMatchObject({ status: 409 })
  })

  it('lets guests send requests and see only theirs, viewers only read', async () => {
    const { owner, workspace, project } = await setup()
    const guest = await addTestMember(db, workspace.id, 'guest')
    const viewer = await addTestMember(db, workspace.id, 'viewer')
    await createIntakeRequest(db, owner.id, workspace.id, { title: 'Internal', description: '' })
    const mine = await createIntakeRequest(db, guest.id, workspace.id, { title: 'From the client', description: '' })

    expect((await listIntakeRequests(db, guest.id, workspace.id, { status: 'pending' })).map(r => r.title)).toEqual(['From the client'])
    expect(await listIntakeRequests(db, viewer.id, workspace.id, { status: 'pending' })).toHaveLength(2)
    await expect(createIntakeRequest(db, viewer.id, workspace.id, { title: 'x', description: '' })).rejects.toMatchObject({ status: 403 })
    await expect(acceptIntakeRequest(db, guest.id, workspace.id, mine.id, { projectId: project.id, status: 'todo', priority: 'none', assigneeId: null })).rejects.toMatchObject({ status: 403 })
    await expect(declineIntakeRequest(db, viewer.id, workspace.id, mine.id)).rejects.toMatchObject({ status: 403 })
  })

  it('answers 404 for a request of another workspace', async () => {
    const { owner, workspace } = await setup()
    const request = await createIntakeRequest(db, owner.id, workspace.id, { title: 'Elsewhere', description: '' })
    const other = await createTestWorkspace(db, owner.id)

    await expect(declineIntakeRequest(db, owner.id, other.id, request.id)).rejects.toMatchObject({ status: 404 })
  })
})
