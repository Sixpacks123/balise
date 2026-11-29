import { describe, expect, it } from 'vitest'
import type { CreateTaskInput } from '#shared/schemas/tasks'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { getFocus as getFocusV1 } from '../v1/operations'
import { createAgent } from './agents'
import { clearFocus, getFocus, setFocus } from './focus'
import { createProject, updateProject } from './projects'
import { createTask, updateTask } from './tasks'

const db = useTestDb()

const base: Omit<CreateTaskInput, 'projectId' | 'title'> = { parentId: null, description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, epicId: null, releaseIds: [] }

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const web = await createProject(db, owner.id, workspace.id, { key: 'WEB', name: 'Web', description: '' })
  const login = await createTask(db, owner.id, workspace.id, { ...base, projectId: web.id, title: 'Login page' })
  const signup = await createTask(db, owner.id, workspace.id, { ...base, projectId: web.id, title: 'Signup page' })
  return { owner, workspace, web, login, signup }
}

describe('focus', () => {
  it('keeps one task in focus per person, replaced by the next one', async () => {
    const { owner, workspace, login, signup } = await setup()
    expect(await getFocus(db, owner.id, workspace.id)).toBeNull()

    await setFocus(db, owner.id, workspace.id, login.id)
    expect(await getFocus(db, owner.id, workspace.id)).toMatchObject({ taskId: login.id, ref: 'WEB-1', title: 'Login page', status: 'todo' })

    expect(await setFocus(db, owner.id, workspace.id, signup.id)).toMatchObject({ ref: 'WEB-2' })
    expect(await getFocus(db, owner.id, workspace.id)).toMatchObject({ ref: 'WEB-2' })

    await clearFocus(db, owner.id, workspace.id)
    expect(await getFocus(db, owner.id, workspace.id)).toBeNull()
  })

  it('is personal and per workspace', async () => {
    const { owner, workspace, login } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    const elsewhere = await createTestWorkspace(db, owner.id)
    await setFocus(db, owner.id, workspace.id, login.id)

    expect(await getFocus(db, member.id, workspace.id)).toBeNull()
    expect(await getFocus(db, owner.id, elsewhere.id)).toBeNull()
    await expect(setFocus(db, owner.id, elsewhere.id, login.id)).rejects.toMatchObject({ status: 404 })
    await expect(getFocus(db, (await createTestUser(db)).id, workspace.id)).rejects.toMatchObject({ status: 404 })
  })

  it('drops a finished task or one the person can no longer see', async () => {
    const { owner, workspace, web, login, signup } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    await setFocus(db, owner.id, workspace.id, login.id)
    await updateTask(db, owner.id, workspace.id, login.id, { status: 'done' })
    expect(await getFocus(db, owner.id, workspace.id)).toBeNull()
    await expect(setFocus(db, owner.id, workspace.id, login.id)).rejects.toMatchObject({ status: 400 })

    await setFocus(db, member.id, workspace.id, signup.id)
    await updateProject(db, owner.id, workspace.id, web.id, { isPrivate: true })
    expect(await getFocus(db, member.id, workspace.id)).toBeNull()
  })

  it('tells the API the task in focus with its context, and an agent the focus of its owner', async () => {
    const { owner, workspace, login } = await setup()
    const auth = { userId: owner.id, workspaceId: workspace.id, role: 'owner' as const, scopes: ['read' as const], agent: null }
    expect(await getFocusV1(db, auth)).toBeNull()

    await setFocus(db, owner.id, workspace.id, login.id)
    expect(await getFocusV1(db, auth)).toMatchObject({ ref: 'WEB-1', project: { key: 'WEB' }, branch: null, focusedSince: expect.any(String) })

    const agent = await createAgent(db, owner.id, workspace.id, { name: 'Coder', access: 'contribute', projectIds: null })
    expect(await getFocusV1(db, { ...auth, userId: agent.id, role: 'member', agent: 'contribute' })).toMatchObject({ ref: 'WEB-1' })

    const other = await createProject(db, owner.id, workspace.id, { key: 'API', name: 'API', description: '' })
    const limited = await createAgent(db, owner.id, workspace.id, { name: 'Limited', access: 'contribute', projectIds: [other.id] })
    expect(await getFocusV1(db, { ...auth, userId: limited.id, role: 'member', agent: 'contribute' })).toBeNull()
  })
})
