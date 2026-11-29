import { and, asc, eq, inArray, ne } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import { createTaskSchema } from '#shared/schemas/tasks'
import type {
  CreateProjectTemplateInput, CreateTaskTemplateInput, ProjectTemplateContent, TemplateLocale, UpdateProjectTemplateInput, UpdateTaskTemplateInput
} from '#shared/schemas/templates'
import type { Db, Tx } from '../db'
import { labels, milestones, projects, projectTemplates, taskLabels, taskTemplateLabels, taskTemplates, tasks } from '../db/schema'
import { requireRole } from './access'
import { logActivity } from './activity'
import { assertLabels } from './labels'
import { insertTask } from './tasks'

const taskColumns = {
  id: taskTemplates.id,
  name: taskTemplates.name,
  titlePrefix: taskTemplates.titlePrefix,
  description: taskTemplates.description,
  priority: taskTemplates.priority,
  subtasks: taskTemplates.subtasks
}

const defaults: Record<TemplateLocale, Omit<CreateTaskTemplateInput, 'labelIds'>[]> = {
  en: [{
    name: 'Bug',
    titlePrefix: '[Bug] ',
    description: '## Steps to reproduce\n\n1. \n\n## Expected result\n\n\n## Actual result\n\n\n## Environment\n\n',
    priority: 'high',
    subtasks: ['Reproduce the bug', 'Write a test that fails', 'Fix the bug']
  }, {
    name: 'Spike',
    titlePrefix: '[Spike] ',
    description: '## Question\n\n\n## Time box\n\n\n## Findings\n\n\n## Recommendation\n\n',
    priority: 'none',
    subtasks: []
  }, {
    name: 'Release to production',
    titlePrefix: '[Release] ',
    description: '## Version\n\n\n## Changes\n\n\n## Rollback plan\n\n',
    priority: 'high',
    subtasks: ['Check that the pipeline is green', 'Back up the database', 'Tag the version', 'Deploy to production', 'Check the application in production', 'Announce the release']
  }],
  fr: [{
    name: 'Bug',
    titlePrefix: '[Bug] ',
    description: '## Étapes pour reproduire\n\n1. \n\n## Résultat attendu\n\n\n## Résultat obtenu\n\n\n## Environnement\n\n',
    priority: 'high',
    subtasks: ['Reproduire le bug', 'Écrire un test qui échoue', 'Corriger le bug']
  }, {
    name: 'Spike',
    titlePrefix: '[Spike] ',
    description: '## Question\n\n\n## Durée maximale\n\n\n## Constats\n\n\n## Recommandation\n\n',
    priority: 'none',
    subtasks: []
  }, {
    name: 'Mise en production',
    titlePrefix: '[MEP] ',
    description: '## Version\n\n\n## Changements\n\n\n## Plan de retour arrière\n\n',
    priority: 'high',
    subtasks: ['Vérifier que la pipeline est verte', 'Sauvegarder la base de données', 'Taguer la version', 'Déployer en production', 'Vérifier l\'application en production', 'Annoncer la mise en production']
  }]
}

/** The templates a new workspace starts with, in the language of its creator. Names already taken are skipped. */
export async function insertDefaultTaskTemplates(tx: Tx, workspaceId: string, locale: TemplateLocale) {
  return tx
    .insert(taskTemplates)
    .values(defaults[locale].map(template => ({ workspaceId, ...template })))
    .onConflictDoNothing()
    .returning({ id: taskTemplates.id, name: taskTemplates.name })
}

async function withLabels<T extends { id: string }>(db: Db | Tx, workspaceId: string, rows: T[]) {
  const ids = rows.map(row => row.id)
  const links = ids.length
    ? await db.select({ templateId: taskTemplateLabels.templateId, labelId: taskTemplateLabels.labelId }).from(taskTemplateLabels).where(and(eq(taskTemplateLabels.workspaceId, workspaceId), inArray(taskTemplateLabels.templateId, ids)))
    : []
  return rows.map(row => ({ ...row, labelIds: links.filter(link => link.templateId === row.id).map(link => link.labelId) }))
}

export async function listTaskTemplates(db: Db, actorId: string, workspaceId: string) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  const rows = await db.select(taskColumns).from(taskTemplates).where(eq(taskTemplates.workspaceId, workspaceId)).orderBy(asc(taskTemplates.name))
  return withLabels(db, workspaceId, rows)
}

export type TaskTemplate = Awaited<ReturnType<typeof listTaskTemplates>>[number]

async function findTaskTemplate(tx: Tx, workspaceId: string, templateId: string) {
  const [row] = await tx.select(taskColumns).from(taskTemplates).where(and(eq(taskTemplates.workspaceId, workspaceId), eq(taskTemplates.id, templateId)))
  if (!row) {
    throw createError({ status: 404, message: 'Task template not found' })
  }
  const [template] = await withLabels(tx, workspaceId, [row])
  return template!
}

async function assertFreeName(db: Db, table: typeof taskTemplates | typeof projectTemplates, workspaceId: string, name: string | undefined, templateId?: string) {
  if (name === undefined) {
    return
  }
  const [taken] = await db.select({ id: table.id }).from(table).where(and(eq(table.workspaceId, workspaceId), eq(table.name, name), templateId ? ne(table.id, templateId) : undefined))
  if (taken) {
    throw createError({ status: 409, message: `A template named ${name} already exists` })
  }
}

async function setTemplateLabels(tx: Tx, workspaceId: string, templateId: string, labelIds: string[]) {
  await tx.delete(taskTemplateLabels).where(and(eq(taskTemplateLabels.workspaceId, workspaceId), eq(taskTemplateLabels.templateId, templateId)))
  const unique = [...new Set(labelIds)]
  if (unique.length) {
    await tx.insert(taskTemplateLabels).values(unique.map(labelId => ({ workspaceId, templateId, labelId })))
  }
}

export async function createTaskTemplate(db: Db, actorId: string, workspaceId: string, input: CreateTaskTemplateInput) {
  await requireRole(db, workspaceId, actorId, 'admin')
  await assertLabels(db, workspaceId, input.labelIds)
  await assertFreeName(db, taskTemplates, workspaceId, input.name)
  const { labelIds, ...fields } = input
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(taskTemplates).values({ workspaceId, ...fields }).returning({ id: taskTemplates.id })
    await setTemplateLabels(tx, workspaceId, row!.id, labelIds)
    await logActivity(tx, { workspaceId, actorId, entityType: 'task_template', entityId: row!.id, action: 'created', data: { name: input.name } })
    return findTaskTemplate(tx, workspaceId, row!.id)
  })
}

export async function updateTaskTemplate(db: Db, actorId: string, workspaceId: string, templateId: string, input: UpdateTaskTemplateInput) {
  await requireRole(db, workspaceId, actorId, 'admin')
  await assertLabels(db, workspaceId, input.labelIds)
  await assertFreeName(db, taskTemplates, workspaceId, input.name, templateId)
  const { labelIds, ...fields } = input
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(taskTemplates)
      .set({ ...fields, updatedAt: new Date() })
      .where(and(eq(taskTemplates.workspaceId, workspaceId), eq(taskTemplates.id, templateId)))
      .returning({ name: taskTemplates.name })
    if (!row) {
      throw createError({ status: 404, message: 'Task template not found' })
    }
    if (labelIds) {
      await setTemplateLabels(tx, workspaceId, templateId, labelIds)
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'task_template', entityId: templateId, action: 'updated', data: { name: row.name, fields: Object.keys(input) } })
    return findTaskTemplate(tx, workspaceId, templateId)
  })
}

export async function deleteTaskTemplate(db: Db, actorId: string, workspaceId: string, templateId: string) {
  await requireRole(db, workspaceId, actorId, 'admin')
  await db.transaction(async (tx) => {
    const [row] = await tx.delete(taskTemplates).where(and(eq(taskTemplates.workspaceId, workspaceId), eq(taskTemplates.id, templateId))).returning({ name: taskTemplates.name })
    if (!row) {
      throw createError({ status: 404, message: 'Task template not found' })
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'task_template', entityId: templateId, action: 'deleted', data: { name: row.name } })
  })
}

/** Adds back the default templates, for a workspace created before them or that deleted them. */
export async function addDefaultTaskTemplates(db: Db, actorId: string, workspaceId: string, locale: TemplateLocale) {
  await requireRole(db, workspaceId, actorId, 'admin')
  await db.transaction(async (tx) => {
    for (const row of await insertDefaultTaskTemplates(tx, workspaceId, locale)) {
      await logActivity(tx, { workspaceId, actorId, entityType: 'task_template', entityId: row.id, action: 'created', data: { name: row.name } })
    }
  })
  return listTaskTemplates(db, actorId, workspaceId)
}

const projectColumns = {
  id: projectTemplates.id,
  name: projectTemplates.name,
  description: projectTemplates.description,
  content: projectTemplates.content,
  createdAt: projectTemplates.createdAt
}

function today() {
  return new Date().toISOString().slice(0, 10)
}

const day = 24 * 60 * 60 * 1000

function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(to) - Date.parse(from)) / day)
}

function addDays(from: string, days: number) {
  return new Date(Date.parse(from) + days * day).toISOString().slice(0, 10)
}

/** A template without its tasks: their number is enough to choose one. */
function summary({ content, ...row }: { id: string, name: string, description: string, content: ProjectTemplateContent, createdAt: Date }) {
  return {
    ...row,
    milestones: content.milestones.map(milestone => ({ name: milestone.name, offsetDays: milestone.offsetDays })),
    taskCount: content.tasks.reduce((sum, task) => sum + 1 + task.subtasks.length, 0)
  }
}

/** Admins only: only they create projects, and a template shows the milestones of a project they may not see. */
export async function listProjectTemplates(db: Db, actorId: string, workspaceId: string) {
  await requireRole(db, workspaceId, actorId, 'admin')
  const rows = await db.select(projectColumns).from(projectTemplates).where(eq(projectTemplates.workspaceId, workspaceId)).orderBy(asc(projectTemplates.name))
  return rows.map(summary)
}

/** Copies the milestones, with their dates relative to today, and the tasks and subtasks of a project, not canceled ones. */
async function projectContent(db: Db, workspaceId: string, projectId: string): Promise<ProjectTemplateContent> {
  const [milestoneRows, taskRows] = await Promise.all([
    db
      .select({ id: milestones.id, name: milestones.name, description: milestones.description, targetDate: milestones.targetDate })
      .from(milestones)
      .where(and(eq(milestones.workspaceId, workspaceId), eq(milestones.projectId, projectId)))
      .orderBy(asc(milestones.targetDate), asc(milestones.name)),
    db
      .select({ id: tasks.id, parentId: tasks.parentId, title: tasks.title, description: tasks.description, priority: tasks.priority, milestoneId: tasks.milestoneId })
      .from(tasks)
      .where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.projectId, projectId), ne(tasks.status, 'canceled')))
      .orderBy(asc(tasks.position), asc(tasks.number))
  ])
  const links = taskRows.length
    ? await db.select({ taskId: taskLabels.taskId, labelId: taskLabels.labelId }).from(taskLabels).where(and(eq(taskLabels.workspaceId, workspaceId), inArray(taskLabels.taskId, taskRows.map(task => task.id))))
    : []
  const from = today()
  const copy = (task: typeof taskRows[number]) => ({
    title: task.title,
    description: task.description,
    priority: task.priority,
    labelIds: links.filter(link => link.taskId === task.id).map(link => link.labelId)
  })
  const milestoneIndex = (id: string | null) => {
    const index = milestoneRows.findIndex(milestone => milestone.id === id)
    return index < 0 ? null : index
  }
  return {
    milestones: milestoneRows.map(milestone => ({
      name: milestone.name,
      description: milestone.description,
      offsetDays: milestone.targetDate ? daysBetween(from, milestone.targetDate) : null
    })),
    tasks: taskRows.filter(task => !task.parentId).map(task => ({
      ...copy(task),
      milestone: milestoneIndex(task.milestoneId),
      subtasks: taskRows.filter(subtask => subtask.parentId === task.id).map(copy)
    }))
  }
}

export async function createProjectTemplate(db: Db, actorId: string, workspaceId: string, input: CreateProjectTemplateInput) {
  await requireRole(db, workspaceId, actorId, 'admin')
  const [project] = await db.select({ key: projects.key }).from(projects).where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, input.projectId)))
  if (!project) {
    throw createError({ status: 404, message: 'Project not found' })
  }
  await assertFreeName(db, projectTemplates, workspaceId, input.name)
  const content = await projectContent(db, workspaceId, input.projectId)
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(projectTemplates)
      .values({ workspaceId, name: input.name, description: input.description, content, createdById: actorId })
      .returning(projectColumns)
    await logActivity(tx, { workspaceId, actorId, entityType: 'project_template', entityId: row!.id, action: 'created', data: { name: input.name, key: project.key } })
    return summary(row!)
  })
}

export async function updateProjectTemplate(db: Db, actorId: string, workspaceId: string, templateId: string, input: UpdateProjectTemplateInput) {
  await requireRole(db, workspaceId, actorId, 'admin')
  await assertFreeName(db, projectTemplates, workspaceId, input.name, templateId)
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(projectTemplates)
      .set(input)
      .where(and(eq(projectTemplates.workspaceId, workspaceId), eq(projectTemplates.id, templateId)))
      .returning(projectColumns)
    if (!row) {
      throw createError({ status: 404, message: 'Project template not found' })
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'project_template', entityId: templateId, action: 'updated', data: { name: row.name, fields: Object.keys(input) } })
    return summary(row)
  })
}

export async function deleteProjectTemplate(db: Db, actorId: string, workspaceId: string, templateId: string) {
  await requireRole(db, workspaceId, actorId, 'admin')
  await db.transaction(async (tx) => {
    const [row] = await tx.delete(projectTemplates).where(and(eq(projectTemplates.workspaceId, workspaceId), eq(projectTemplates.id, templateId))).returning({ name: projectTemplates.name })
    if (!row) {
      throw createError({ status: 404, message: 'Project template not found' })
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'project_template', entityId: templateId, action: 'deleted', data: { name: row.name } })
  })
}

/** The template a new project is created from; unknown is a 400, as for any other reference in an input. */
export async function findProjectTemplate(db: Db, workspaceId: string, templateId: string) {
  const [row] = await db.select({ name: projectTemplates.name, content: projectTemplates.content }).from(projectTemplates).where(and(eq(projectTemplates.workspaceId, workspaceId), eq(projectTemplates.id, templateId)))
  if (!row) {
    throw createError({ status: 400, message: 'Unknown project template' })
  }
  return row
}

/** Creates the milestones and tasks of a template in a new project, in the transaction of the project. */
export async function applyProjectTemplate(tx: Tx, actorId: string, workspaceId: string, projectId: string, content: ProjectTemplateContent) {
  const from = today()
  const milestoneIds: string[] = []
  for (const milestone of content.milestones) {
    const [row] = await tx
      .insert(milestones)
      .values({ workspaceId, projectId, name: milestone.name, description: milestone.description, targetDate: milestone.offsetDays === null ? null : addDays(from, milestone.offsetDays) })
      .returning({ id: milestones.id })
    await logActivity(tx, { workspaceId, actorId, entityType: 'milestone', entityId: row!.id, action: 'created', data: { name: milestone.name } })
    milestoneIds.push(row!.id)
  }
  const used = [...new Set(content.tasks.flatMap(task => [task, ...task.subtasks]).flatMap(task => task.labelIds))]
  const existing = new Set(used.length
    ? (await tx.select({ id: labels.id }).from(labels).where(and(eq(labels.workspaceId, workspaceId), inArray(labels.id, used)))).map(label => label.id)
    : [])
  const fields = (task: ProjectTemplateContent['tasks'][number]['subtasks'][number], extra: { parentId?: string, milestoneId?: string | null }) => createTaskSchema.parse({
    projectId,
    title: task.title,
    description: task.description,
    priority: task.priority,
    labelIds: task.labelIds.filter(id => existing.has(id)),
    ...extra
  })
  for (const task of content.tasks) {
    const parentId = await insertTask(tx, actorId, workspaceId, fields(task, { milestoneId: task.milestone === null ? null : milestoneIds[task.milestone] ?? null }))
    for (const subtask of task.subtasks) {
      await insertTask(tx, actorId, workspaceId, fields(subtask, { parentId }))
    }
  }
}
