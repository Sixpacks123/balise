import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import type { CreateTaskInput } from '#shared/schemas/tasks'
import { comments, tasks, users } from '../db/schema'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { deleteOwnAccount, exportAccountData } from './account'
import { addComment } from './comments'
import { createProject } from './projects'
import { statusOf } from './statuses'
import { createTask } from './tasks'
import { createTodo } from './todos'

const db = useTestDb()

const base: Omit<CreateTaskInput, 'projectId' | 'title' | 'assigneeId'> = { parentId: null, description: '', status: 'todo', priority: 'none', dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: [] }

describe('account', () => {
  it('exports the data of the account, only from its workspaces', async () => {
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    const member = await addTestMember(db, workspace.id, 'member')
    const project = await createProject(db, owner.id, workspace.id, { key: 'EXP', name: 'Export', description: '' })
    const assigned = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Assigned', assigneeId: member.id })
    await createTask(db, member.id, workspace.id, { ...base, projectId: project.id, title: 'Created', assigneeId: null })
    await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Other', assigneeId: null })
    await addComment(db, member.id, workspace.id, assigned.id, 'On it')
    await createTodo(db, member.id, workspace.id, { title: 'Call back', notes: '', dueDate: null })

    const other = await createTestWorkspace(db, owner.id)
    const otherProject = await createProject(db, owner.id, other.id, { key: 'OUT', name: 'Out', description: '' })
    const { statusId } = await statusOf(db, other.id, otherProject.id, 'todo')
    const [outside] = await db.insert(tasks).values({ workspaceId: other.id, projectId: otherProject.id, number: 1, title: 'Outside', assigneeId: member.id, statusId }).returning()

    const data = await exportAccountData(db, member.id)

    expect(data.profile.email).toBe(member.email)
    expect(data.workspaces).toEqual([expect.objectContaining({ id: workspace.id, role: 'member' })])
    expect(data.tasks.map(task => [task.ref, task.assignedToMe, task.createdByMe])).toEqual([['EXP-1', true, false], ['EXP-2', false, true]])
    expect(data.tasks.some(task => task.title === outside!.title)).toBe(false)
    expect(data.comments).toEqual([expect.objectContaining({ task: 'EXP-1', body: 'On it' })])
    expect(data.todos).toEqual([expect.objectContaining({ title: 'Call back' })])
  })

  it('deletes the account and keeps shared content without author', async () => {
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    const member = await addTestMember(db, workspace.id, 'member')
    const project = await createProject(db, owner.id, workspace.id, { key: 'DEL', name: 'Delete', description: '' })
    const task = await createTask(db, member.id, workspace.id, { ...base, projectId: project.id, title: 'Kept', assigneeId: member.id })
    const comment = await addComment(db, member.id, workspace.id, task.id, 'Kept too')

    await expect(deleteOwnAccount(db, member.id, 'wrong@test.local')).rejects.toMatchObject({ status: 400 })
    await deleteOwnAccount(db, member.id, member.email.toUpperCase())

    expect(await db.query.users.findFirst({ where: eq(users.id, member.id) })).toBeUndefined()
    const kept = await db.query.tasks.findFirst({ where: eq(tasks.id, task.id) })
    expect(kept).toMatchObject({ createdById: null, assigneeId: null })
    expect(await db.query.comments.findFirst({ where: eq(comments.id, comment.id) })).toMatchObject({ authorId: null })
  })

  it('refuses to delete the sole owner of a workspace', async () => {
    const owner = await createTestUser(db)
    await createTestWorkspace(db, owner.id)

    await expect(deleteOwnAccount(db, owner.id, owner.email)).rejects.toMatchObject({ status: 409 })
  })
})
