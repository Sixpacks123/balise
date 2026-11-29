import { describe, expect, it } from 'vitest'
import type { CreateTaskInput } from '#shared/schemas/tasks'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { addComment, deleteComment, listComments, updateComment } from './comments'
import { createLabel } from './labels'
import { createProject, setProjectMember, updateProject } from './projects'
import { nextDueDate } from '#shared/schemas/tasks'
import { createMilestone } from './planning'
import { createTask, deleteTask, deleteTasks, getTaskByRef, listTasks, updateTask, updateTasks } from './tasks'

const db = useTestDb()

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'BAL', name: 'Balise', description: '' })
  return { owner, workspace, project }
}

const base: Omit<CreateTaskInput, 'projectId' | 'title'> = { parentId: null, description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: [] }

describe('tasks', () => {
  it('numbers tasks per project and finds them by reference', async () => {
    const { owner, workspace, project } = await setup()

    const first = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'First' })
    const second = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Second' })

    expect([first.ref, second.ref]).toEqual(['BAL-1', 'BAL-2'])
    expect((await getTaskByRef(db, owner.id, workspace.id, 'bal-2')).id).toBe(second.id)
    await expect(getTaskByRef(db, owner.id, workspace.id, 'BAL-99')).rejects.toMatchObject({ status: 404 })
  })

  it('updates status, assignee, due date and labels, and filters on them', async () => {
    const { owner, workspace, project } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    const bug = await createLabel(db, member.id, workspace.id, { name: 'bug', color: 'error' })
    const task = await createTask(db, member.id, workspace.id, { ...base, projectId: project.id, title: 'Fix login' })

    const updated = await updateTask(db, member.id, workspace.id, task.id, { status: 'in_progress', assigneeId: member.id, dueDate: '2026-12-01', labelIds: [bug.id] })
    expect(updated).toMatchObject({ status: 'in_progress', assigneeId: member.id, dueDate: '2026-12-01', labelIds: [bug.id] })

    const query = { limit: 50 }
    expect(await listTasks(db, owner.id, workspace.id, { ...query, status: ['in_progress'] })).toHaveLength(1)
    expect(await listTasks(db, owner.id, workspace.id, { ...query, status: ['done'] })).toHaveLength(0)
    expect(await listTasks(db, owner.id, workspace.id, { ...query, labelId: bug.id })).toHaveLength(1)
    expect(await listTasks(db, owner.id, workspace.id, { ...query, assigneeId: owner.id })).toHaveLength(0)
    expect(await listTasks(db, owner.id, workspace.id, { ...query, q: 'LOGIN' })).toHaveLength(1)
    expect(await listTasks(db, owner.id, workspace.id, { ...query, q: '%' })).toHaveLength(0)
  })

  it('keeps one label per scope, the last one given', async () => {
    const { owner, workspace, project } = await setup()
    const [front, back, bug, high] = await Promise.all(['area::front', 'area::back', 'bug', 'level::high'].map(name => createLabel(db, owner.id, workspace.id, { name, color: 'neutral' })))
    const task = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Scoped', labelIds: [front!.id, bug!.id, back!.id] })
    expect(task.labelIds.sort()).toEqual([bug!.id, back!.id].sort())

    await updateTasks(db, owner.id, workspace.id, { taskIds: [task.id], addLabelIds: [front!.id, high!.id], removeLabelIds: [] })
    expect((await getTaskByRef(db, owner.id, workspace.id, task.ref)).labelIds.sort()).toEqual([bug!.id, front!.id, high!.id].sort())
  })

  it('refuses an assignee or a label from another workspace', async () => {
    const { owner, workspace, project } = await setup()
    const outsider = await createTestUser(db)
    const other = await createTestWorkspace(db, outsider.id)
    const foreign = await createLabel(db, outsider.id, other.id, { name: 'foreign', color: 'neutral' })

    await expect(createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'x', assigneeId: outsider.id })).rejects.toMatchObject({ status: 400 })
    await expect(createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'x', labelIds: [foreign.id] })).rejects.toMatchObject({ status: 400 })
  })

  it('keeps tasks inside their workspace', async () => {
    const { owner, workspace, project } = await setup()
    const outsider = await createTestUser(db)
    const other = await createTestWorkspace(db, outsider.id)
    const task = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Secret' })

    await expect(createTask(db, outsider.id, other.id, { ...base, projectId: project.id, title: 'x' })).rejects.toMatchObject({ status: 404 })
    await expect(updateTask(db, outsider.id, other.id, task.id, { title: 'Stolen' })).rejects.toMatchObject({ status: 404 })
    await expect(listTasks(db, outsider.id, workspace.id, { limit: 10 })).rejects.toMatchObject({ status: 404 })
    expect(await listTasks(db, outsider.id, other.id, { limit: 10 })).toEqual([])
  })

  it('lets a viewer read but not write', async () => {
    const { owner, workspace, project } = await setup()
    const viewer = await addTestMember(db, workspace.id, 'viewer')
    const task = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Read only' })

    expect(await listTasks(db, viewer.id, workspace.id, { limit: 10 })).toHaveLength(1)
    await expect(updateTask(db, viewer.id, workspace.id, task.id, { title: 'No' })).rejects.toMatchObject({ status: 403 })
    await expect(deleteTask(db, viewer.id, workspace.id, task.id)).rejects.toMatchObject({ status: 403 })
    await expect(addComment(db, viewer.id, workspace.id, task.id, 'Hi')).rejects.toMatchObject({ status: 403 })
  })
})

describe('subtasks', () => {
  it('links a subtask to its parent, one level deep, in the same project', async () => {
    const { owner, workspace, project } = await setup()
    const other = await createProject(db, owner.id, workspace.id, { key: 'OTH', name: 'Other', description: '' })
    const parent = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Parent' })
    const child = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, parentId: parent.id, title: 'Child' })

    expect(child).toMatchObject({ parentId: parent.id, parentRef: 'BAL-1' })
    expect(await listTasks(db, owner.id, workspace.id, { parentId: parent.id, limit: 50 })).toMatchObject([{ id: child.id }])

    await expect(createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, parentId: child.id, title: 'Grandchild' })).rejects.toMatchObject({ status: 400 })
    await expect(createTask(db, owner.id, workspace.id, { ...base, projectId: other.id, parentId: parent.id, title: 'Elsewhere' })).rejects.toMatchObject({ status: 400 })
    await expect(updateTask(db, owner.id, workspace.id, parent.id, { parentId: parent.id })).rejects.toMatchObject({ status: 400 })
    const third = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Third' })
    await expect(updateTask(db, owner.id, workspace.id, parent.id, { parentId: third.id })).rejects.toMatchObject({ status: 400 })

    expect(await updateTask(db, owner.id, workspace.id, child.id, { parentId: null })).toMatchObject({ parentId: null, parentRef: null })
  })

  it('refuses a parent from another workspace', async () => {
    const { owner, workspace, project } = await setup()
    const outsider = await setup()
    const foreign = await createTask(db, outsider.owner.id, outsider.workspace.id, { ...base, projectId: outsider.project.id, title: 'Foreign' })
    await expect(createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, parentId: foreign.id, title: 'Child' })).rejects.toMatchObject({ status: 400 })
  })
})

describe('recurring tasks', () => {
  it('computes the next due date', () => {
    expect(nextDueDate('2026-12-31', 'daily')).toBe('2027-01-01')
    expect(nextDueDate('2026-02-25', 'weekly')).toBe('2026-03-04')
    expect(nextDueDate('2026-01-31', 'monthly')).toBe('2026-02-28')
    expect(nextDueDate('2026-12-15', 'monthly')).toBe('2027-01-15')
  })

  it('creates the next occurrence once when a recurring task is done', async () => {
    const { owner, workspace, project } = await setup()
    const bug = await createLabel(db, owner.id, workspace.id, { name: 'ops', color: 'info' })
    const task = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Weekly backup check', dueDate: '2026-12-07', recurrence: 'weekly', assigneeId: owner.id, labelIds: [bug.id] })

    await updateTask(db, owner.id, workspace.id, task.id, { status: 'done' })
    await updateTask(db, owner.id, workspace.id, task.id, { status: 'todo' })
    await updateTask(db, owner.id, workspace.id, task.id, { status: 'done' })

    const all = await listTasks(db, owner.id, workspace.id, { projectId: project.id, limit: 50 })
    expect(all).toHaveLength(2)
    expect(all.find(t => t.id === task.id)).toMatchObject({ recurrence: null, status: 'done' })
    expect(all.find(t => t.id !== task.id)).toMatchObject({ ref: 'BAL-2', title: 'Weekly backup check', status: 'todo', dueDate: '2026-12-14', recurrence: 'weekly', assigneeId: owner.id, labelIds: [bug.id] })
  })
})

describe('dependencies', () => {
  it('links blockers across projects and refuses cycles', async () => {
    const { owner, workspace, project } = await setup()
    const other = await createProject(db, owner.id, workspace.id, { key: 'API', name: 'API', description: '' })
    const api = await createTask(db, owner.id, workspace.id, { ...base, projectId: other.id, title: 'Expose endpoint' })
    const ui = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Call endpoint' })
    const release = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Release' })

    expect(await updateTask(db, owner.id, workspace.id, ui.id, { blockedByIds: [api.id] })).toMatchObject({ blockedBy: [{ id: api.id, ref: 'API-1', status: 'todo' }] })
    await updateTask(db, owner.id, workspace.id, release.id, { blockedByIds: [ui.id] })
    expect(await getTaskByRef(db, owner.id, workspace.id, 'API-1')).toMatchObject({ blocks: [{ ref: 'BAL-1' }] })

    await expect(updateTask(db, owner.id, workspace.id, api.id, { blockedByIds: [release.id] })).rejects.toMatchObject({ status: 400, message: expect.stringContaining('cycle') })
    await expect(updateTask(db, owner.id, workspace.id, api.id, { blockedByIds: [api.id] })).rejects.toMatchObject({ status: 400 })

    expect(await updateTask(db, owner.id, workspace.id, ui.id, { blockedByIds: [] })).toMatchObject({ blockedBy: [] })
  })

  it('filters open tasks blocked by, or blocking, an unfinished task', async () => {
    const { owner, workspace, project } = await setup()
    const add = (title: string) => createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title })
    const blocker = await add('Blocker')
    const blocked = await add('Blocked')
    await add('Free')
    await updateTask(db, owner.id, workspace.id, blocked.id, { blockedByIds: [blocker.id] })
    const titles = async (dependency: 'blocked' | 'blocking') =>
      (await listTasks(db, owner.id, workspace.id, { projectId: project.id, limit: 50, dependency })).map(task => task.title)

    expect(await titles('blocked')).toEqual(['Blocked'])
    expect(await titles('blocking')).toEqual(['Blocker'])

    await updateTask(db, owner.id, workspace.id, blocked.id, { status: 'done' })
    expect(await titles('blocked')).toEqual([])
    expect(await titles('blocking')).toEqual([])

    await updateTask(db, owner.id, workspace.id, blocked.id, { status: 'todo' })
    await updateTask(db, owner.id, workspace.id, blocker.id, { status: 'canceled' })
    expect(await titles('blocked')).toEqual([])
    expect(await titles('blocking')).toEqual([])
  })

  it('leaves out blockers of a project the actor cannot see', async () => {
    const { owner, workspace, project } = await setup()
    const secret = await createProject(db, owner.id, workspace.id, { key: 'SEC', name: 'Secret', description: '' })
    await updateProject(db, owner.id, workspace.id, secret.id, { isPrivate: true })
    const viewer = await addTestMember(db, workspace.id, 'member')
    await setProjectMember(db, owner.id, workspace.id, project.id, viewer.id, 'viewer')
    const hidden = await createTask(db, owner.id, workspace.id, { ...base, projectId: secret.id, title: 'Hidden' })
    const task = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Waiting' })
    await updateTask(db, owner.id, workspace.id, task.id, { blockedByIds: [hidden.id] })

    expect(await listTasks(db, owner.id, workspace.id, { projectId: project.id, limit: 50, dependency: 'blocked' })).toHaveLength(1)
    expect(await listTasks(db, viewer.id, workspace.id, { projectId: project.id, limit: 50, dependency: 'blocked' })).toEqual([])
  })

  it('refuses a blocker from another workspace', async () => {
    const { owner, workspace, project } = await setup()
    const outsider = await setup()
    const foreign = await createTask(db, outsider.owner.id, outsider.workspace.id, { ...base, projectId: outsider.project.id, title: 'Foreign' })
    const task = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Task' })
    await expect(updateTask(db, owner.id, workspace.id, task.id, { blockedByIds: [foreign.id] })).rejects.toMatchObject({ status: 400 })
  })
})

describe('bulk edit', () => {
  it('changes several tasks and adds or removes labels without replacing them', async () => {
    const { owner, workspace, project } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    const bug = await createLabel(db, owner.id, workspace.id, { name: 'bug', color: 'error' })
    const ui = await createLabel(db, owner.id, workspace.id, { name: 'ui', color: 'info' })
    const first = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'First', labelIds: [ui.id] })
    const second = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Second', labelIds: [bug.id] })

    const updated = await updateTasks(db, member.id, workspace.id, { taskIds: [first.id, second.id], status: 'in_progress', priority: 'high', assigneeId: member.id, addLabelIds: [bug.id], removeLabelIds: [ui.id] })
    expect(updated).toMatchObject([
      { id: first.id, status: 'in_progress', priority: 'high', assigneeId: member.id, labelIds: [bug.id] },
      { id: second.id, status: 'in_progress', priority: 'high', assigneeId: member.id, labelIds: [bug.id] }
    ])
    const activity = await db.query.activityLog.findMany({ where: (log, { and, eq }) => and(eq(log.workspaceId, workspace.id), eq(log.action, 'updated')) })
    expect(activity).toHaveLength(2)
  })

  it('sets a milestone only on tasks of one project', async () => {
    const { owner, workspace, project } = await setup()
    const other = await createProject(db, owner.id, workspace.id, { key: 'API', name: 'API', description: '' })
    const milestone = await createMilestone(db, owner.id, workspace.id, { projectId: project.id, name: 'Beta', description: '', targetDate: null })
    const first = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'First' })
    const second = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Second' })
    const foreign = await createTask(db, owner.id, workspace.id, { ...base, projectId: other.id, title: 'Foreign' })

    expect(await updateTasks(db, owner.id, workspace.id, { taskIds: [first.id, second.id], milestoneId: milestone.id, addLabelIds: [], removeLabelIds: [] })).toMatchObject([{ milestoneId: milestone.id }, { milestoneId: milestone.id }])
    await expect(updateTasks(db, owner.id, workspace.id, { taskIds: [first.id, foreign.id], milestoneId: milestone.id, addLabelIds: [], removeLabelIds: [] })).rejects.toMatchObject({ status: 400 })
    await expect(updateTasks(db, owner.id, workspace.id, { taskIds: [foreign.id], milestoneId: milestone.id, addLabelIds: [], removeLabelIds: [] })).rejects.toMatchObject({ status: 400 })
    expect(await updateTasks(db, owner.id, workspace.id, { taskIds: [first.id, foreign.id], milestoneId: null, addLabelIds: [], removeLabelIds: [] })).toMatchObject([{ milestoneId: null }, { milestoneId: null }])
  })

  it('refuses tasks of another workspace and viewers, and changes nothing then', async () => {
    const { owner, workspace, project } = await setup()
    const outsider = await setup()
    const viewer = await addTestMember(db, workspace.id, 'viewer')
    const task = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Mine' })
    const foreign = await createTask(db, outsider.owner.id, outsider.workspace.id, { ...base, projectId: outsider.project.id, title: 'Foreign' })

    await expect(updateTasks(db, owner.id, workspace.id, { taskIds: [task.id, foreign.id], status: 'done', addLabelIds: [], removeLabelIds: [] })).rejects.toMatchObject({ status: 404 })
    await expect(updateTasks(db, viewer.id, workspace.id, { taskIds: [task.id], status: 'done', addLabelIds: [], removeLabelIds: [] })).rejects.toMatchObject({ status: 403 })
    await expect(deleteTasks(db, owner.id, workspace.id, [task.id, foreign.id])).rejects.toMatchObject({ status: 404 })
    expect(await getTaskByRef(db, owner.id, workspace.id, 'BAL-1')).toMatchObject({ status: 'todo' })
  })

  it('deletes several tasks', async () => {
    const { owner, workspace, project } = await setup()
    const first = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'First' })
    const second = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Second' })
    await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Kept' })

    await deleteTasks(db, owner.id, workspace.id, [first.id, second.id])
    expect((await listTasks(db, owner.id, workspace.id, { limit: 50 })).map(task => task.title)).toEqual(['Kept'])
  })
})

describe('comments', () => {
  it('lets the author edit and an admin delete', async () => {
    const { owner, workspace, project } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    const other = await addTestMember(db, workspace.id, 'member')
    const task = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Discuss' })

    const comment = await addComment(db, member.id, workspace.id, task.id, 'First draft')
    expect(comment).toMatchObject({ body: 'First draft', authorId: member.id })
    await expect(updateComment(db, other.id, workspace.id, task.id, comment.id, 'Mine now')).rejects.toMatchObject({ status: 403 })
    expect((await updateComment(db, member.id, workspace.id, task.id, comment.id, 'Final')).body).toBe('Final')
    await expect(deleteComment(db, other.id, workspace.id, task.id, comment.id)).rejects.toMatchObject({ status: 403 })
    await deleteComment(db, owner.id, workspace.id, task.id, comment.id)
    expect(await listComments(db, owner.id, workspace.id, task.id)).toEqual([])
  })
})
