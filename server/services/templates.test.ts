import { and, eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { createTaskSchema } from '#shared/schemas/tasks'
import { applyTaskTemplate, createTaskTemplateSchema } from '#shared/schemas/templates'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { activityLog } from '../db/schema'
import { createLabel, deleteLabel } from './labels'
import { createMilestone, listMilestones } from './planning'
import { createProject } from './projects'
import { createTask, listTasks } from './tasks'
import {
  addDefaultTaskTemplates, createProjectTemplate, createTaskTemplate, deleteProjectTemplate, deleteTaskTemplate, listProjectTemplates, listTaskTemplates, updateProjectTemplate, updateTaskTemplate
} from './templates'
import { createWorkspace } from './workspaces'

const db = useTestDb()

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'TPL', name: 'Templates', description: '' })
  return { owner, workspace, project }
}

function inDays(days: number) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

describe('task templates', () => {
  it('gives a new workspace the default templates, in the language of its creator', async () => {
    const owner = await createTestUser(db)
    const workspace = await createWorkspace(db, owner.id, { name: 'Équipe', locale: 'fr' })

    const templates = await listTaskTemplates(db, owner.id, workspace.id)
    expect(templates.map(template => template.name)).toEqual(['Bug', 'Mise en production', 'Spike'])
    expect(templates[0]).toMatchObject({ titlePrefix: '[Bug] ', priority: 'high', description: expect.stringContaining('Étapes pour reproduire') })
  })

  it('adds back the missing default templates only', async () => {
    const { owner, workspace } = await setup()
    await createTaskTemplate(db, owner.id, workspace.id, createTaskTemplateSchema.parse({ name: 'Bug', titlePrefix: 'BUG: ' }))

    const templates = await addDefaultTaskTemplates(db, owner.id, workspace.id, 'en')

    expect(templates.map(template => [template.name, template.titlePrefix])).toEqual([['Bug', 'BUG: '], ['Release to production', '[Release] '], ['Spike', '[Spike] ']])
  })

  it('is managed by admins and read by every member', async () => {
    const { owner, workspace } = await setup()
    const label = await createLabel(db, owner.id, workspace.id, { name: 'bug', color: 'error' })
    const viewer = await addTestMember(db, workspace.id, 'viewer')
    const member = await addTestMember(db, workspace.id, 'member')

    const template = await createTaskTemplate(db, owner.id, workspace.id, createTaskTemplateSchema.parse({ name: 'Bug', titlePrefix: '[Bug] ', labelIds: [label.id], subtasks: ['Reproduce', 'Fix'] }))
    expect(template).toMatchObject({ name: 'Bug', labelIds: [label.id], subtasks: ['Reproduce', 'Fix'] })
    expect(await listTaskTemplates(db, viewer.id, workspace.id)).toHaveLength(1)

    await expect(createTaskTemplate(db, member.id, workspace.id, createTaskTemplateSchema.parse({ name: 'Spike' }))).rejects.toMatchObject({ status: 403 })
    await expect(updateTaskTemplate(db, member.id, workspace.id, template.id, { name: 'Bugs' })).rejects.toMatchObject({ status: 403 })
    await expect(deleteTaskTemplate(db, member.id, workspace.id, template.id)).rejects.toMatchObject({ status: 403 })

    expect(await updateTaskTemplate(db, owner.id, workspace.id, template.id, { priority: 'urgent', labelIds: [] })).toMatchObject({ priority: 'urgent', labelIds: [] })
    await deleteTaskTemplate(db, owner.id, workspace.id, template.id)
    expect(await listTaskTemplates(db, owner.id, workspace.id)).toEqual([])
    const logged = await db.select({ action: activityLog.action }).from(activityLog).where(and(eq(activityLog.workspaceId, workspace.id), eq(activityLog.entityType, 'task_template')))
    expect(logged.map(row => row.action)).toEqual(['created', 'updated', 'deleted'])
  })

  it('refuses a taken name, an unknown label and a template of another workspace', async () => {
    const { owner, workspace } = await setup()
    const other = await setup()
    const foreignLabel = await createLabel(db, other.owner.id, other.workspace.id, { name: 'elsewhere', color: 'neutral' })
    const template = await createTaskTemplate(db, owner.id, workspace.id, createTaskTemplateSchema.parse({ name: 'Bug' }))
    const spike = await createTaskTemplate(db, owner.id, workspace.id, createTaskTemplateSchema.parse({ name: 'Spike' }))

    await expect(createTaskTemplate(db, owner.id, workspace.id, createTaskTemplateSchema.parse({ name: 'Bug' }))).rejects.toMatchObject({ status: 409 })
    await expect(updateTaskTemplate(db, owner.id, workspace.id, spike.id, { name: 'Bug' })).rejects.toMatchObject({ status: 409 })
    await expect(createTaskTemplate(db, owner.id, workspace.id, createTaskTemplateSchema.parse({ name: 'Ops', labelIds: [foreignLabel.id] }))).rejects.toMatchObject({ status: 400 })
    await expect(updateTaskTemplate(db, other.owner.id, other.workspace.id, template.id, { name: 'Mine' })).rejects.toMatchObject({ status: 404 })
    await expect(deleteTaskTemplate(db, other.owner.id, other.workspace.id, template.id)).rejects.toMatchObject({ status: 404 })
    expect(await updateTaskTemplate(db, owner.id, workspace.id, template.id, { name: 'Bug' })).toMatchObject({ name: 'Bug' })
  })

  it('creates the subtasks with the task, in one transaction', async () => {
    const { owner, workspace, project } = await setup()
    const template = await createTaskTemplate(db, owner.id, workspace.id, createTaskTemplateSchema.parse({ name: 'Release', subtasks: ['Tag', 'Deploy'] }))

    const task = await createTask(db, owner.id, workspace.id, createTaskSchema.parse({ projectId: project.id, title: 'Release 1.0', templateId: template.id }))

    expect(await listTasks(db, owner.id, workspace.id, { parentId: task.id, limit: 50 })).toMatchObject([{ ref: 'TPL-2', title: 'Tag', parentRef: 'TPL-1' }, { ref: 'TPL-3', title: 'Deploy', parentRef: 'TPL-1' }])
    const logged = await db.select({ data: activityLog.data }).from(activityLog).where(and(eq(activityLog.workspaceId, workspace.id), eq(activityLog.entityType, 'task'), eq(activityLog.action, 'created')))
    expect(logged).toHaveLength(3)
  })

  it('refuses a template with subtasks for a subtask, and an unknown template', async () => {
    const { owner, workspace, project } = await setup()
    const other = await setup()
    const template = await createTaskTemplate(db, owner.id, workspace.id, createTaskTemplateSchema.parse({ name: 'Release', subtasks: ['Deploy'] }))
    const parent = await createTask(db, owner.id, workspace.id, createTaskSchema.parse({ projectId: project.id, title: 'Parent' }))

    await expect(createTask(db, owner.id, workspace.id, createTaskSchema.parse({ projectId: project.id, parentId: parent.id, title: 'Child', templateId: template.id }))).rejects.toMatchObject({ status: 400 })
    await expect(createTask(db, other.owner.id, other.workspace.id, createTaskSchema.parse({ projectId: other.project.id, title: 'Elsewhere', templateId: template.id }))).rejects.toMatchObject({ status: 400 })
    expect(await listTasks(db, owner.id, workspace.id, { projectId: project.id, limit: 50 })).toHaveLength(1)
  })

  it('fills a new task without adding the prefix twice', () => {
    const template = { titlePrefix: '[Bug] ', description: '## Steps', priority: 'high' as const, labelIds: ['a'] }

    expect(applyTaskTemplate(template, { title: 'Crash', description: '', priority: 'none', labelIds: ['b'] })).toEqual({ title: '[Bug] Crash', description: '## Steps', priority: 'high', labelIds: ['a', 'b'] })
    expect(applyTaskTemplate(template, { title: '[Bug] Crash', description: 'Mine', priority: 'low', labelIds: ['a'] })).toEqual({ title: '[Bug] Crash', description: 'Mine', priority: 'low', labelIds: ['a'] })
  })
})

describe('project templates', () => {
  it('copies milestones, tasks and subtasks of a project, without assignee, due date or status', async () => {
    const { owner, workspace, project } = await setup()
    const label = await createLabel(db, owner.id, workspace.id, { name: 'infra', color: 'info' })
    const gone = await createLabel(db, owner.id, workspace.id, { name: 'gone', color: 'neutral' })
    const kickoff = await createMilestone(db, owner.id, workspace.id, { projectId: project.id, name: 'Kickoff', description: 'Start', targetDate: inDays(7) })
    await createMilestone(db, owner.id, workspace.id, { projectId: project.id, name: 'Someday', description: '', targetDate: null })
    const setupTask = await createTask(db, owner.id, workspace.id, createTaskSchema.parse({
      projectId: project.id, title: 'Set up servers', status: 'done', priority: 'high', assigneeId: owner.id, dueDate: inDays(3), labelIds: [label.id, gone.id], milestoneId: kickoff.id
    }))
    await createTask(db, owner.id, workspace.id, createTaskSchema.parse({ projectId: project.id, parentId: setupTask.id, title: 'Order the servers', labelIds: [label.id] }))
    await createTask(db, owner.id, workspace.id, createTaskSchema.parse({ projectId: project.id, title: 'Dropped idea', status: 'canceled' }))

    const template = await createProjectTemplate(db, owner.id, workspace.id, { projectId: project.id, name: 'Client project', description: 'Our usual setup' })
    expect(template).toMatchObject({ name: 'Client project', taskCount: 2, milestones: [{ name: 'Kickoff', offsetDays: 7 }, { name: 'Someday', offsetDays: null }] })
    await deleteLabel(db, owner.id, workspace.id, gone.id)

    const copy = await createProject(db, owner.id, workspace.id, { key: 'NEW', name: 'New client', description: '', templateId: template.id })

    const milestones = await listMilestones(db, owner.id, workspace.id, copy.id)
    expect(milestones).toMatchObject([{ name: 'Kickoff', description: 'Start', targetDate: inDays(7), closedAt: null }, { name: 'Someday', targetDate: null }])
    const copied = await listTasks(db, owner.id, workspace.id, { projectId: copy.id, limit: 50 })
    expect(copied).toMatchObject([
      { ref: 'NEW-1', title: 'Set up servers', status: 'todo', priority: 'high', assigneeId: null, dueDate: null, labelIds: [label.id], milestoneId: milestones[0]!.id, parentRef: null },
      { ref: 'NEW-2', title: 'Order the servers', parentRef: 'NEW-1', labelIds: [label.id] }
    ])
    const [created] = await db.select({ data: activityLog.data }).from(activityLog).where(and(eq(activityLog.workspaceId, workspace.id), eq(activityLog.entityType, 'project'), eq(activityLog.entityId, copy.id)))
    expect(created!.data).toMatchObject({ key: 'NEW', template: 'Client project' })
  })

  it('is managed and read by admins only, and renamed or deleted', async () => {
    const { owner, workspace, project } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    const viewer = await addTestMember(db, workspace.id, 'viewer')
    const admin = await addTestMember(db, workspace.id, 'admin')
    const template = await createProjectTemplate(db, owner.id, workspace.id, { projectId: project.id, name: 'Empty', description: '' })

    expect(await listProjectTemplates(db, admin.id, workspace.id)).toMatchObject([{ id: template.id, name: 'Empty', taskCount: 0, milestones: [] }])
    await expect(listProjectTemplates(db, member.id, workspace.id)).rejects.toMatchObject({ status: 403 })
    await expect(listProjectTemplates(db, viewer.id, workspace.id)).rejects.toMatchObject({ status: 403 })
    await expect(createProjectTemplate(db, member.id, workspace.id, { projectId: project.id, name: 'Mine', description: '' })).rejects.toMatchObject({ status: 403 })
    await expect(createProjectTemplate(db, owner.id, workspace.id, { projectId: project.id, name: 'Empty', description: '' })).rejects.toMatchObject({ status: 409 })

    expect(await updateProjectTemplate(db, owner.id, workspace.id, template.id, { name: 'Blank' })).toMatchObject({ name: 'Blank' })
    await deleteProjectTemplate(db, owner.id, workspace.id, template.id)
    expect(await listProjectTemplates(db, owner.id, workspace.id)).toEqual([])
    await expect(deleteProjectTemplate(db, owner.id, workspace.id, template.id)).rejects.toMatchObject({ status: 404 })
  })

  it('keeps templates and projects to their workspace', async () => {
    const { owner, workspace, project } = await setup()
    const other = await setup()
    const template = await createProjectTemplate(db, owner.id, workspace.id, { projectId: project.id, name: 'Ours', description: '' })

    await expect(createProjectTemplate(db, other.owner.id, other.workspace.id, { projectId: project.id, name: 'Stolen', description: '' })).rejects.toMatchObject({ status: 404 })
    await expect(createProject(db, other.owner.id, other.workspace.id, { key: 'STO', name: 'Stolen', description: '', templateId: template.id })).rejects.toMatchObject({ status: 400 })
    await expect(updateProjectTemplate(db, other.owner.id, other.workspace.id, template.id, { name: 'Stolen' })).rejects.toMatchObject({ status: 404 })
  })
})
