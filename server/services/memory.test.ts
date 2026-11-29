import { describe, expect, it } from 'vitest'
import { createNoteSchema, updateNoteSchema } from '#shared/schemas/memory'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { createEpic } from './epics'
import { createLabel } from './labels'
import { setGuestProjects } from './members'
import { createNote, deleteNote, listNotes, recallNotes, updateNote } from './memory'
import { createProject, updateProject } from './projects'
import { createTask } from './tasks'

const db = useTestDb()

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'MEM', name: 'Memory', description: '' })
  const task = (title: string, fields: { description?: string, epicId?: string | null, labelIds?: string[] } = {}) => createTask(db, owner.id, workspace.id, {
    projectId: project.id, parentId: null, title, description: fields.description ?? '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null,
    recurrence: null, labelIds: fields.labelIds ?? [], milestoneId: null, cycleId: null, epicId: fields.epicId ?? null, releaseIds: []
  })
  const note = (body: string, fields: Partial<{ kind: 'fact' | 'convention' | 'pitfall', taskId: string, replacesId: string }> = {}) =>
    createNote(db, owner.id, workspace.id, createNoteSchema.parse({ projectId: project.id, body, ...fields }))
  return { owner, workspace, project, task, note }
}

describe('project memory', () => {
  it('records notes with their author and origin task, and replaces an outdated one', async () => {
    const { owner, workspace, project, task, note } = await setup()
    const origin = await task('Set up the database')
    const old = await note('Tests run against balise_test', { kind: 'convention', taskId: origin.id })
    expect(old).toMatchObject({ kind: 'convention', taskRef: 'MEM-1', authorId: owner.id, authorIsAgent: false, supersededById: null })

    const current = await note('Each agent runs its tests against its own database', { kind: 'convention', replacesId: old.id })
    expect(await listNotes(db, owner.id, workspace.id, project.id)).toMatchObject([
      { id: current.id, supersededById: null },
      { id: old.id, supersededById: current.id }
    ])
    expect(await recallNotes(db, owner.id, workspace.id, project.id, { limit: 10 })).toMatchObject([{ id: current.id }])

    await updateNote(db, owner.id, workspace.id, current.id, { kind: 'pitfall', body: 'Never share balise_test between agents' })
    await expect(deleteNote(db, owner.id, workspace.id, current.id)).rejects.toMatchObject({ status: 409 })
    await deleteNote(db, owner.id, workspace.id, old.id)
    expect(await listNotes(db, owner.id, workspace.id, project.id)).toMatchObject([{ id: current.id, kind: 'pitfall', body: 'Never share balise_test between agents' }])
  })

  it('only replaces with and replaces current notes, so that replacements never loop', async () => {
    const { owner, workspace, note } = await setup()
    const first = await note('First')
    const second = await note('Second')
    const third = await note('Third')

    await updateNote(db, owner.id, workspace.id, first.id, { supersededById: second.id })
    await expect(updateNote(db, owner.id, workspace.id, second.id, { supersededById: first.id })).rejects.toMatchObject({ status: 400 })
    await expect(note('Again', { replacesId: first.id })).rejects.toMatchObject({ status: 400 })

    await updateNote(db, owner.id, workspace.id, second.id, { supersededById: third.id })
    expect(await updateNote(db, owner.id, workspace.id, first.id, { body: 'First, edited', supersededById: second.id })).toMatchObject({ supersededById: second.id })
  })

  it('refuses an update without any field', () => {
    expect(updateNoteSchema.safeParse({}).success).toBe(false)
    expect(updateNoteSchema.safeParse({ taskId: null }).success).toBe(true)
  })

  it('finds nothing for a search without any usable word', async () => {
    const { owner, workspace, project, note } = await setup()
    const bus = await note('The CI bus is slow')

    expect(await recallNotes(db, owner.id, workspace.id, project.id, { q: 'a to of', limit: 10 })).toEqual([])
    expect((await recallNotes(db, owner.id, workspace.id, project.id, { q: 'bus', limit: 10 })).map(item => item.id)).toEqual([bus.id])
  })

  it('ranks the notes relevant to a task by task, epic, labels and words, without the others', async () => {
    const { owner, workspace, project, task, note } = await setup()
    const epic = await createEpic(db, owner.id, workspace.id, { projectId: project.id, title: 'Billing', description: '', status: 'planned', parentId: null, labelIds: [] })
    const label = await createLabel(db, owner.id, workspace.id, { name: 'backend', color: 'info' })
    const target = await task('Send the invoices by email', { description: 'Use the mailer queue', epicId: epic.id, labelIds: [label.id] })
    const sameEpic = await task('Compute taxes', { epicId: epic.id })
    const sameLabel = await task('Rotate logs', { labelIds: [label.id] })

    const onTask = await note('Invoices are numbered per year', { taskId: target.id })
    const byEpic = await note('Amounts are stored in cents', { taskId: sameEpic.id })
    const byLabel = await note('Jobs live in server/tasks', { taskId: sameLabel.id })
    const byWords = await note('The mailer retries three times')
    await note('The logo is purple')

    const recalled = await recallNotes(db, owner.id, workspace.id, project.id, { taskId: target.id, limit: 10 })
    expect(recalled.map(item => item.id)).toEqual([onTask.id, byEpic.id, byWords.id, byLabel.id])
    expect(await recallNotes(db, owner.id, workspace.id, project.id, { taskId: target.id, limit: 2 })).toHaveLength(2)
    expect((await recallNotes(db, owner.id, workspace.id, project.id, { q: 'mailers', limit: 10 })).map(item => item.id)).toEqual([byWords.id])
  })

  it('refuses a task or a note of another project, and a note replacing itself', async () => {
    const { owner, workspace, task, note } = await setup()
    const other = await createProject(db, owner.id, workspace.id, { key: 'OTH', name: 'Other', description: '' })
    const elsewhere = await createTask(db, owner.id, workspace.id, {
      projectId: other.id, parentId: null, title: 'Elsewhere', description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null,
      recurrence: null, labelIds: [], milestoneId: null, cycleId: null, epicId: null, releaseIds: []
    })
    const foreign = await createNote(db, owner.id, workspace.id, createNoteSchema.parse({ projectId: other.id, body: 'Other project' }))
    const own = await note('Ours')
    await task('Ours too')

    await expect(note('Bad task', { taskId: elsewhere.id })).rejects.toMatchObject({ status: 400 })
    await expect(note('Bad note', { replacesId: foreign.id })).rejects.toMatchObject({ status: 400 })
    await expect(updateNote(db, owner.id, workspace.id, own.id, { supersededById: own.id })).rejects.toMatchObject({ status: 400 })
    await expect(recallNotes(db, owner.id, workspace.id, own.projectId, { taskId: elsewhere.id, limit: 5 })).rejects.toMatchObject({ status: 400 })
  })

  it('lets viewers and invited guests read and members write, and hides private projects and other workspaces', async () => {
    const { owner, workspace, project, note } = await setup()
    const viewer = await addTestMember(db, workspace.id, 'viewer')
    const member = await addTestMember(db, workspace.id, 'member')
    const written = await createNote(db, member.id, workspace.id, createNoteSchema.parse({ projectId: project.id, body: 'Deploys go out on Tuesday' }))
    await note('Second')

    expect(await listNotes(db, viewer.id, workspace.id, project.id)).toHaveLength(2)
    await expect(createNote(db, viewer.id, workspace.id, createNoteSchema.parse({ projectId: project.id, body: 'No' }))).rejects.toMatchObject({ status: 403 })
    await expect(updateNote(db, viewer.id, workspace.id, written.id, { body: 'No' })).rejects.toMatchObject({ status: 403 })
    await expect(deleteNote(db, viewer.id, workspace.id, written.id)).rejects.toMatchObject({ status: 403 })

    const stranger = await createTestUser(db)
    const otherWorkspace = await createTestWorkspace(db, stranger.id)
    await expect(updateNote(db, stranger.id, otherWorkspace.id, written.id, { body: 'No' })).rejects.toMatchObject({ status: 404 })

    const guest = await addTestMember(db, workspace.id, 'guest')
    await expect(listNotes(db, guest.id, workspace.id, project.id)).rejects.toMatchObject({ status: 404 })
    await setGuestProjects(db, owner.id, workspace.id, guest.id, [project.id])
    expect(await recallNotes(db, guest.id, workspace.id, project.id, { q: 'deploys', limit: 10 })).toMatchObject([{ id: written.id }])
    await expect(updateNote(db, guest.id, workspace.id, written.id, { body: 'No' })).rejects.toMatchObject({ status: 403 })

    await updateProject(db, owner.id, workspace.id, project.id, { isPrivate: true })
    await expect(listNotes(db, member.id, workspace.id, project.id)).rejects.toMatchObject({ status: 404 })
    await expect(deleteNote(db, member.id, workspace.id, written.id)).rejects.toMatchObject({ status: 404 })
  })
})
