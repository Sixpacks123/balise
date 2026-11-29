import { describe, expect, it } from 'vitest'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { createProject, updateProject } from './projects'
import { createTask } from './tasks'
import { createAbsence, deleteAbsence, getWorkload, listAbsences } from './workload'

const db = useTestDb()
const now = new Date('2026-12-01T09:00:00Z')

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'BAL', name: 'Balise', description: '' })
  const task = (title: string, assigneeId: string | null, dueDate: string | null, status: 'todo' | 'done' = 'todo') => createTask(db, owner.id, workspace.id, {
    projectId: project.id, parentId: null, title, description: '', status, priority: 'none', assigneeId, dueDate, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: []
  })
  return { owner, workspace, project, task }
}

describe('workload', () => {
  it('counts the open assigned tasks of each member by due date', async () => {
    const { owner, workspace, task } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    await task('Overdue', member.id, '2026-11-20')
    await task('Today', member.id, '2026-12-01')
    await task('In six days', member.id, '2026-12-07')
    await task('Next week', member.id, '2026-12-08')
    await task('Someday', member.id, null)
    await task('Done', member.id, '2026-11-20', 'done')
    await task('Nobody', null, '2026-11-20')

    const workload = await getWorkload(db, owner.id, workspace.id, now)
    expect(workload.find(row => row.userId === owner.id)).toMatchObject({ overdue: 0, dueThisWeek: 0, later: 0, tasks: [] })
    const row = workload.find(row => row.userId === member.id)!
    expect(row).toMatchObject({ overdue: 1, dueThisWeek: 2, later: 2 })
    expect(row.tasks.map(t => t.title)).toEqual(['Overdue', 'Today', 'In six days', 'Next week', 'Someday'])
    expect(row.tasks[0]).toMatchObject({ ref: 'BAL-1', duringAbsence: false })
  })

  it('flags the tasks due while their assignee is away', async () => {
    const { owner, workspace, task } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    await createAbsence(db, member.id, workspace.id, { startDate: '2026-12-10', endDate: '2026-12-20', note: 'Holidays' })
    await task('Before', member.id, '2026-12-09')
    await task('During', member.id, '2026-12-20')

    const row = (await getWorkload(db, owner.id, workspace.id, now)).find(row => row.userId === member.id)!
    expect(row.absences).toEqual([{ id: expect.any(String), startDate: '2026-12-10', endDate: '2026-12-20', note: 'Holidays' }])
    expect(row.tasks.map(t => [t.title, t.duringAbsence])).toEqual([['Before', false], ['During', true]])
  })

  it('leaves out the tasks of projects the reader cannot see, and is hidden from guests', async () => {
    const { owner, workspace } = await setup()
    const viewer = await addTestMember(db, workspace.id, 'viewer')
    const guest = await addTestMember(db, workspace.id, 'guest')
    const secret = await createProject(db, owner.id, workspace.id, { key: 'SEC', name: 'Secret', description: '' })
    await updateProject(db, owner.id, workspace.id, secret.id, { isPrivate: true })
    await createTask(db, owner.id, workspace.id, {
      projectId: secret.id, parentId: null, title: 'Hidden', description: '', status: 'todo', priority: 'none', assigneeId: owner.id, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: []
    })

    expect((await getWorkload(db, owner.id, workspace.id, now)).find(row => row.userId === owner.id)!.later).toBe(1)
    expect((await getWorkload(db, viewer.id, workspace.id, now)).find(row => row.userId === owner.id)!.later).toBe(0)
    await expect(getWorkload(db, guest.id, workspace.id, now)).rejects.toMatchObject({ status: 403 })
    await expect(listAbsences(db, guest.id, workspace.id, now)).rejects.toMatchObject({ status: 403 })
    const stranger = await createTestUser(db)
    await expect(getWorkload(db, stranger.id, workspace.id, now)).rejects.toMatchObject({ status: 404 })
  })
})

describe('absences', () => {
  it('lists the current and upcoming absences, and shows the note only to the member and the admins', async () => {
    const { owner, workspace } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    const colleague = await addTestMember(db, workspace.id, 'member')
    await createAbsence(db, member.id, workspace.id, { startDate: '2026-11-01', endDate: '2026-11-05', note: 'Past' })
    await createAbsence(db, member.id, workspace.id, { startDate: '2026-11-30', endDate: '2026-12-02', note: 'Doctor' })

    expect(await listAbsences(db, member.id, workspace.id, now)).toMatchObject([{ userId: member.id, startDate: '2026-11-30', endDate: '2026-12-02', note: 'Doctor' }])
    expect(await listAbsences(db, owner.id, workspace.id, now)).toMatchObject([{ note: 'Doctor' }])
    expect(await listAbsences(db, colleague.id, workspace.id, now)).toMatchObject([{ note: null }])
  })

  it('lets admins declare and remove the absences of others, members only their own', async () => {
    const { owner, workspace } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    const viewer = await addTestMember(db, workspace.id, 'viewer')
    const input = { startDate: '2026-12-10', endDate: '2026-12-11', note: '' }

    const byAdmin = await createAbsence(db, owner.id, workspace.id, { ...input, userId: member.id })
    expect(byAdmin).toMatchObject({ userId: member.id })
    await expect(createAbsence(db, member.id, workspace.id, { ...input, userId: owner.id })).rejects.toMatchObject({ status: 403 })
    await expect(createAbsence(db, viewer.id, workspace.id, input)).rejects.toMatchObject({ status: 403 })
    await expect(createAbsence(db, owner.id, workspace.id, { ...input, userId: (await createTestUser(db)).id })).rejects.toMatchObject({ status: 400 })

    const own = await createAbsence(db, member.id, workspace.id, input)
    const ownerAbsence = await createAbsence(db, owner.id, workspace.id, input)
    await expect(deleteAbsence(db, member.id, workspace.id, ownerAbsence.id)).rejects.toMatchObject({ status: 403 })
    await deleteAbsence(db, member.id, workspace.id, own.id)
    await deleteAbsence(db, owner.id, workspace.id, byAdmin.id)
    expect((await listAbsences(db, owner.id, workspace.id, now)).map(a => a.id)).toEqual([ownerAbsence.id])

    const other = await createTestWorkspace(db, owner.id)
    await expect(deleteAbsence(db, owner.id, other.id, ownerAbsence.id)).rejects.toMatchObject({ status: 404 })
  })
})
