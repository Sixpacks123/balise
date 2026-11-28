import { describe, expect, it } from 'vitest'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import {
  acceptIntakeRequest, createIntakeForm, createIntakeRequest, declineIntakeRequest, deleteIntakeForm, getIntakeForm, getPublicIntakeForm,
  listIntakeRequests, renewIntakeFormToken, submitPublicIntake, updateIntakeForm
} from './intake'
import { createProject, setProjectMember } from './projects'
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

describe('public intake forms', () => {
  const sent = { kind: 'bug' as const, title: 'Export fails', description: '<b>Crash</b> on export', email: 'client@example.com', website: '' }

  it('sends a request without an account to the triage inbox', async () => {
    const { owner, workspace, project } = await setup()
    const form = await createIntakeForm(db, owner.id, workspace.id, { projectId: project.id })
    expect(form).toMatchObject({ title: 'Balise', enabled: true, token: expect.stringMatching(/^form_/) })
    expect(await createIntakeForm(db, owner.id, workspace.id, { projectId: project.id })).toMatchObject({ id: form.id })
    await updateIntakeForm(db, owner.id, workspace.id, form.id, { title: 'Report a problem', intro: 'We answer within a day.' })

    expect(await getPublicIntakeForm(db, form.token)).toEqual({ title: 'Report a problem', intro: 'We answer within a day.' })
    expect(await submitPublicIntake(db, form.token, sent)).toEqual({ formTitle: 'Report a problem', contactEmail: 'client@example.com' })

    const [request] = await listIntakeRequests(db, owner.id, workspace.id, { status: 'pending' })
    expect(request).toMatchObject({ title: 'Export fails', description: '<b>Crash</b> on export', kind: 'bug', contactEmail: 'client@example.com', createdById: null, formTitle: 'Report a problem', formProjectId: project.id })
    const accepted = await acceptIntakeRequest(db, owner.id, workspace.id, request!.id, { projectId: project.id, status: 'backlog', priority: 'none', assigneeId: null })
    expect(accepted).toMatchObject({ taskRef: 'BAL-1', contactEmail: 'client@example.com' })
  })

  it('drops what a bot sends in the trap field', async () => {
    const { owner, workspace } = await setup()
    const form = await createIntakeForm(db, owner.id, workspace.id, { projectId: null })
    expect(await submitPublicIntake(db, form.token, { ...sent, website: 'http://spam.example' })).toBeNull()
    expect(await listIntakeRequests(db, owner.id, workspace.id, { status: 'pending' })).toEqual([])
  })

  it('stops answering once disabled, renewed or deleted', async () => {
    const { owner, workspace } = await setup()
    const form = await createIntakeForm(db, owner.id, workspace.id, { projectId: null })

    await updateIntakeForm(db, owner.id, workspace.id, form.id, { enabled: false })
    await expect(getPublicIntakeForm(db, form.token)).rejects.toMatchObject({ status: 404 })
    await expect(submitPublicIntake(db, form.token, sent)).rejects.toMatchObject({ status: 404 })

    await updateIntakeForm(db, owner.id, workspace.id, form.id, { enabled: true })
    const renewed = await renewIntakeFormToken(db, owner.id, workspace.id, form.id)
    expect(renewed.token).not.toBe(form.token)
    await expect(getPublicIntakeForm(db, form.token)).rejects.toMatchObject({ status: 404 })
    expect(await getPublicIntakeForm(db, renewed.token)).toMatchObject({ title: expect.any(String) })

    await deleteIntakeForm(db, owner.id, workspace.id, form.id)
    await expect(getPublicIntakeForm(db, renewed.token)).rejects.toMatchObject({ status: 404 })
    expect(await getIntakeForm(db, owner.id, workspace.id, null)).toBeNull()
  })

  it('lets only admins manage forms, project admins for their project', async () => {
    const { owner, workspace, project } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    await expect(createIntakeForm(db, member.id, workspace.id, { projectId: null })).rejects.toMatchObject({ status: 403 })
    await expect(createIntakeForm(db, member.id, workspace.id, { projectId: project.id })).rejects.toMatchObject({ status: 403 })

    await setProjectMember(db, owner.id, workspace.id, project.id, member.id, 'admin')
    const form = await createIntakeForm(db, member.id, workspace.id, { projectId: project.id })
    await expect(updateIntakeForm(db, member.id, workspace.id, form.id, { enabled: false })).resolves.toMatchObject({ enabled: false })

    const other = await createTestWorkspace(db, owner.id)
    await expect(updateIntakeForm(db, owner.id, other.id, form.id, { enabled: true })).rejects.toMatchObject({ status: 404 })
  })
})
