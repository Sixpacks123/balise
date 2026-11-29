import { and, eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import type { CreateTaskInput } from '#shared/schemas/tasks'
import { v1TaskQuerySchema } from '#shared/schemas/v1'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { taskInput } from '../../test/gitlab'
import { activityLog, comments, tasks } from '../db/schema'
import * as v1 from '../v1/operations'
import { addComment, listComments } from './comments'
import { exportRoadmapMarkdown, exportSelectedTasks } from './exports'
import { createLabel } from './labels'
import { createMilestone } from './planning'
import { listActivity } from './activity'
import { createProject, updateProject } from './projects'
import { search } from './search'
import { listTaskRelations, relateTasks } from './task-relations'
import { createTask, deleteTask, deleteTasks, getTask, getTaskByRef, listTasks, updateTask } from './tasks'
import { listTrash, purgeTask, purgeTrash, restoreTasks } from './trash'

const db = useTestDb()

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'BAL', name: 'Balise', description: '' })
  const create = (title: string, input: Partial<CreateTaskInput> = {}) => createTask(db, owner.id, workspace.id, { ...taskInput, ...input, projectId: project.id, title })
  return { owner, workspace, project, create }
}

async function actions(workspaceId: string, entityId: string) {
  const rows = await db.select({ action: activityLog.action }).from(activityLog).where(and(eq(activityLog.workspaceId, workspaceId), eq(activityLog.entityId, entityId))).orderBy(activityLog.createdAt)
  return rows.map(row => row.action)
}

describe('trash', () => {
  it('restores a task with its subtasks, labels, comments and relations', async () => {
    const { owner, workspace, create } = await setup()
    const bug = await createLabel(db, owner.id, workspace.id, { name: 'bug', color: 'error' })
    const task = await create('Login', { labelIds: [bug.id] })
    const subtask = await create('Login form', { parentId: task.id })
    const related = await create('Signup')
    await relateTasks(db, owner.id, workspace.id, task.id, related.id)
    await updateTask(db, owner.id, workspace.id, related.id, { blockedByIds: [task.id] })
    await addComment(db, owner.id, workspace.id, task.id, 'Started')

    await deleteTask(db, owner.id, workspace.id, task.id)
    expect((await listTasks(db, owner.id, workspace.id, { limit: 50 })).map(t => t.title)).toEqual(['Signup'])
    expect((await getTask(db, owner.id, workspace.id, related.id)).blockedBy).toEqual([])
    expect((await listTaskRelations(db, owner.id, workspace.id, related.id)).related).toEqual([])
    const trash = await listTrash(db, owner.id, workspace.id, 30)
    expect(trash).toMatchObject([{ id: task.id, ref: 'BAL-1', title: 'Login', subtasks: 1, deletedByName: owner.name, projectName: 'Balise' }])
    expect(trash[0]!.purgeAt.getTime() - trash[0]!.deletedAt!.getTime()).toBe(30 * 24 * 3600 * 1000)

    await restoreTasks(db, owner.id, workspace.id, [task.id])
    const restored = await getTask(db, owner.id, workspace.id, task.id)
    expect(restored).toMatchObject({ labelIds: [bug.id], blocks: [{ ref: 'BAL-3' }] })
    expect((await getTask(db, owner.id, workspace.id, subtask.id)).parentRef).toBe('BAL-1')
    expect((await listComments(db, owner.id, workspace.id, task.id)).map(c => c.body)).toEqual(['Started'])
    expect((await listTaskRelations(db, owner.id, workspace.id, related.id)).related).toHaveLength(1)
    expect(await listTrash(db, owner.id, workspace.id, 30)).toEqual([])
    expect(await actions(workspace.id, task.id)).toEqual(['created', 'related', 'deleted', 'restored'])
  })

  it('answers 404 for a task in the trash, and never gives its number again', async () => {
    const { owner, workspace, create } = await setup()
    const task = await create('Gone')
    await deleteTasks(db, owner.id, workspace.id, [task.id])

    await expect(getTask(db, owner.id, workspace.id, task.id)).rejects.toMatchObject({ status: 404 })
    await expect(getTaskByRef(db, owner.id, workspace.id, 'BAL-1')).rejects.toMatchObject({ status: 404 })
    await expect(updateTask(db, owner.id, workspace.id, task.id, { title: 'Back' })).rejects.toMatchObject({ status: 404 })
    await expect(addComment(db, owner.id, workspace.id, task.id, 'Hello')).rejects.toMatchObject({ status: 404 })
    await expect(deleteTask(db, owner.id, workspace.id, task.id)).rejects.toMatchObject({ status: 404 })
    await expect(create('Child', { parentId: task.id })).rejects.toMatchObject({ status: 400 })
    expect((await create('Next')).ref).toBe('BAL-2')

    await purgeTask(db, owner.id, workspace.id, task.id)
    expect((await create('After purge')).ref).toBe('BAL-3')
  })

  it('leaves tasks in the trash out of search, the public API and exports', async () => {
    const { owner, workspace, project, create } = await setup()
    const milestone = await createMilestone(db, owner.id, workspace.id, { projectId: project.id, name: 'MVP', description: '', targetDate: null })
    const kept = await create('Kept login', { milestoneId: milestone.id })
    const gone = await create('Gone login', { milestoneId: milestone.id })
    await deleteTask(db, owner.id, workspace.id, gone.id)

    expect((await search(db, owner.id, workspace.id, { q: 'login', limit: 8 })).tasks.map(t => t.title)).toEqual(['Kept login'])
    expect((await search(db, owner.id, workspace.id, { q: 'BAL-2', limit: 8 })).tasks.map(t => t.ref)).not.toContain('BAL-2')

    const auth: v1.ApiAuth = { userId: owner.id, workspaceId: workspace.id, role: 'owner', scopes: ['read', 'write'], agent: null }
    expect((await v1.listTasks(db, auth, v1TaskQuerySchema.parse({ project: 'BAL' }))).tasks.map(t => t.ref)).toEqual(['BAL-1'])
    await expect(v1.getTask(db, auth, 'BAL-2')).rejects.toMatchObject({ status: 404 })
    await expect(v1.deleteTask(db, auth, 'BAL-2')).rejects.toMatchObject({ status: 404 })

    const selection = await exportSelectedTasks(db, owner.id, workspace.id, { taskIds: [kept.id, gone.id], format: 'md' }, 'https://balise.example')
    expect(selection).toContain('BAL-1')
    expect(selection).not.toContain('BAL-2')
    const roadmap = await exportRoadmapMarkdown(db, owner.id, workspace.id, project.id)
    expect(roadmap).toContain('Kept login')
    expect(roadmap).not.toContain('Gone login')
  })

  it('restores a subtask only once its parent is back', async () => {
    const { owner, workspace, create } = await setup()
    const parent = await create('Parent')
    const early = await create('Deleted first', { parentId: parent.id })
    await deleteTask(db, owner.id, workspace.id, early.id)
    await deleteTask(db, owner.id, workspace.id, parent.id)
    expect((await listTrash(db, owner.id, workspace.id, 30)).map(t => [t.title, t.subtasks])).toEqual([['Parent', 0], ['Deleted first', 0]])

    await expect(restoreTasks(db, owner.id, workspace.id, [early.id])).rejects.toMatchObject({ status: 409 })
    await restoreTasks(db, owner.id, workspace.id, [parent.id, early.id])
    expect((await listTasks(db, owner.id, workspace.id, { limit: 50 })).map(t => t.title).sort()).toEqual(['Deleted first', 'Parent'])
  })

  it('restores a subtask on its own when its parent became a subtask meanwhile', async () => {
    const { owner, workspace, create } = await setup()
    const parent = await create('Parent')
    const child = await create('Child', { parentId: parent.id })
    const top = await create('Top')
    await deleteTask(db, owner.id, workspace.id, child.id)
    await updateTask(db, owner.id, workspace.id, parent.id, { parentId: top.id })

    await restoreTasks(db, owner.id, workspace.id, [child.id])
    expect(await getTask(db, owner.id, workspace.id, child.id)).toMatchObject({ parentId: null })
  })

  it('purges only the subtasks deleted with their parent, each in the journal', async () => {
    const { owner, workspace, create } = await setup()
    const parent = await create('Parent')
    const early = await create('Deleted first', { parentId: parent.id })
    const late = await create('Deleted with it', { parentId: parent.id })
    await deleteTask(db, owner.id, workspace.id, early.id)
    await deleteTask(db, owner.id, workspace.id, parent.id)

    await purgeTask(db, owner.id, workspace.id, parent.id)
    expect(await actions(workspace.id, late.id)).toEqual(['created', 'deleted', 'purged'])
    expect((await listTrash(db, owner.id, workspace.id, 30)).map(t => t.title)).toEqual(['Deleted first'])
    await restoreTasks(db, owner.id, workspace.id, [early.id])
    expect(await getTask(db, owner.id, workspace.id, early.id)).toMatchObject({ parentId: null })
  })

  it('keeps the blocking link of a task in the trash when the blockers change', async () => {
    const { owner, workspace, create } = await setup()
    const blocker = await create('Blocker')
    const other = await create('Other')
    const blocked = await create('Blocked')
    await updateTask(db, owner.id, workspace.id, blocked.id, { blockedByIds: [blocker.id] })
    await deleteTask(db, owner.id, workspace.id, blocker.id)
    await updateTask(db, owner.id, workspace.id, blocked.id, { blockedByIds: [other.id] })

    await restoreTasks(db, owner.id, workspace.id, [blocker.id])
    expect((await getTask(db, owner.id, workspace.id, blocked.id)).blockedBy.map(t => t.title).sort()).toEqual(['Blocker', 'Other'])
  })

  it('lets members restore and only admins purge, within the workspace', async () => {
    const { owner, workspace, create } = await setup()
    const outsider = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    const viewer = await addTestMember(db, workspace.id, 'viewer')
    const task = await create('Shared')
    await deleteTask(db, member.id, workspace.id, task.id)

    await expect(listTrash(db, viewer.id, workspace.id, 30)).rejects.toMatchObject({ status: 403 })
    await expect(restoreTasks(db, viewer.id, workspace.id, [task.id])).rejects.toMatchObject({ status: 403 })
    await expect(restoreTasks(db, outsider.owner.id, outsider.workspace.id, [task.id])).rejects.toMatchObject({ status: 404 })
    await expect(purgeTask(db, member.id, workspace.id, task.id)).rejects.toMatchObject({ status: 403 })
    await expect(purgeTask(db, outsider.owner.id, outsider.workspace.id, task.id)).rejects.toMatchObject({ status: 404 })
    await expect(restoreTasks(db, member.id, workspace.id, [(await create('Live')).id])).rejects.toMatchObject({ status: 404 })

    await restoreTasks(db, member.id, workspace.id, [task.id])
    await deleteTask(db, member.id, workspace.id, task.id)
    await purgeTask(db, owner.id, workspace.id, task.id)
    expect(await db.select().from(tasks).where(eq(tasks.id, task.id))).toEqual([])
    expect(await actions(workspace.id, task.id)).toEqual(['created', 'deleted', 'restored', 'deleted', 'purged'])
  })

  it('keeps the history of a purged task of a private project hidden from non-members', async () => {
    const { owner, workspace, project, create } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    const task = await create('Secret plan')
    await addComment(db, owner.id, workspace.id, task.id, 'Hush')
    await updateProject(db, owner.id, workspace.id, project.id, { isPrivate: true })
    await deleteTask(db, owner.id, workspace.id, task.id)
    await purgeTask(db, owner.id, workspace.id, task.id)

    const visible = await listActivity(db, member.id, workspace.id, { limit: 50 })
    expect(visible.filter(entry => entry.entityType === 'task' || entry.entityType === 'comment')).toEqual([])
    expect((await listActivity(db, owner.id, workspace.id, { limit: 50 })).filter(entry => entry.entityId === task.id).map(entry => entry.action)).toContain('purged')
  })

  it('purges tasks deleted before the retention period, with their subtasks and comments', async () => {
    const { owner, workspace, create } = await setup()
    const old = await create('Old')
    const oldSubtask = await create('Old subtask', { parentId: old.id })
    await addComment(db, owner.id, workspace.id, old.id, 'Note')
    const recent = await create('Recent')
    await deleteTasks(db, owner.id, workspace.id, [old.id, recent.id])
    await db.update(tasks).set({ deletedAt: new Date(Date.now() - 31 * 24 * 3600 * 1000) }).where(and(eq(tasks.workspaceId, workspace.id), eq(tasks.parentId, old.id)))
    await db.update(tasks).set({ deletedAt: new Date(Date.now() - 31 * 24 * 3600 * 1000) }).where(eq(tasks.id, old.id))

    expect(await purgeTrash(db, 30)).toBeGreaterThanOrEqual(2)
    const left = await db.select({ id: tasks.id }).from(tasks).where(eq(tasks.workspaceId, workspace.id))
    expect(left.map(row => row.id)).toEqual([recent.id])
    expect(await db.select().from(comments).where(eq(comments.taskId, old.id))).toEqual([])
    expect(await actions(workspace.id, old.id)).toEqual(['created', 'deleted', 'purged'])
    expect(await actions(workspace.id, oldSubtask.id)).toEqual(['created', 'deleted', 'purged'])
  })
})
