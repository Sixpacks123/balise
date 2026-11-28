import { eq } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type * as z from 'zod'
import type { UpdateTaskInput } from '#shared/schemas/tasks'
import type { v1CreateLabelSchema, v1CreateProjectSchema, V1CreateTask, V1GitlabQuery, V1Task, V1TaskDetail, V1TaskQuery, V1UpdateTask } from '#shared/schemas/v1'
import type { Db } from '../db'
import { workspaces } from '../db/schema'
import { addComment as addTaskComment, listComments } from '../services/comments'
import { listGitlabItems } from '../services/gitlab'
import { createLabel as createWorkspaceLabel, listLabels as listWorkspaceLabels } from '../services/labels'
import { listMembers as listWorkspaceMembers } from '../services/members'
import { createProject as createWorkspaceProject, getProjectByKey, listProjects as listWorkspaceProjects, type Project } from '../services/projects'
import { createTask as createWorkspaceTask, deleteTask as deleteWorkspaceTask, getTaskByRef, listTasks as listWorkspaceTasks, updateTask as updateWorkspaceTask, type Task } from '../services/tasks'
import type { ApiAuth } from '../services/tokens'

export type { ApiAuth }

type Directory = Awaited<ReturnType<typeof loadDirectory>>

async function loadDirectory(db: Db, auth: ApiAuth) {
  const [members, labels] = await Promise.all([
    listWorkspaceMembers(db, auth.userId, auth.workspaceId),
    listWorkspaceLabels(db, auth.userId, auth.workspaceId)
  ])
  const emailById = new Map(members.map(m => [m.userId, m.email]))
  const labelById = new Map(labels.map(l => [l.id, l.name]))

  function compactTask(task: Task): V1Task {
    return {
      ref: task.ref,
      title: task.title,
      status: task.status,
      priority: task.priority,
      assignee: task.assigneeId ? emailById.get(task.assigneeId) ?? null : null,
      due: task.dueDate,
      labels: task.labelIds.flatMap(id => labelById.get(id) ?? []),
      updated: task.updatedAt.toISOString()
    }
  }

  function assigneeId(value: string | null | undefined) {
    if (value === undefined || value === null) {
      return value
    }
    if (value === 'me') {
      return auth.userId
    }
    const member = members.find(m => m.email === value)
    if (!member) {
      throw createError({ status: 400, message: `No member with email ${value}. Members: ${members.map(m => m.email).join(', ')}` })
    }
    return member.userId
  }

  function labelIds(names: string[] | undefined) {
    return names?.map((name) => {
      const label = labels.find(l => l.name.toLowerCase() === name.toLowerCase())
      if (!label) {
        throw createError({ status: 400, message: `Unknown label ${name}. Labels: ${labels.map(l => l.name).join(', ') || 'none'}` })
      }
      return label.id
    })
  }

  return { members, labels, compactTask, assigneeId, labelIds }
}

function compactGitlabItem(item: Awaited<ReturnType<typeof listGitlabItems>>[number], taskRef: string | null = null) {
  return { kind: item.kind, id: item.externalId, title: item.title, state: item.state, ref: item.ref, task: taskRef, url: item.url, updated: item.updatedAt.toISOString() }
}

function compactProject(project: Project) {
  return { key: project.key, name: project.name, description: project.description, archived: project.archivedAt !== null }
}

export async function me(db: Db, auth: ApiAuth) {
  const { members } = await loadDirectory(db, auth)
  const [workspace] = await db.select({ name: workspaces.name }).from(workspaces).where(eq(workspaces.id, auth.workspaceId))
  return {
    workspace: workspace!.name,
    user: members.find(m => m.userId === auth.userId)!.email,
    role: auth.role,
    scopes: auth.scopes
  }
}

export async function listProjects(db: Db, auth: ApiAuth) {
  return (await listWorkspaceProjects(db, auth.userId, auth.workspaceId)).map(compactProject)
}

export async function createProject(db: Db, auth: ApiAuth, input: z.output<typeof v1CreateProjectSchema>) {
  return compactProject(await createWorkspaceProject(db, auth.userId, auth.workspaceId, input))
}

export async function listMembers(db: Db, auth: ApiAuth) {
  const { members } = await loadDirectory(db, auth)
  return members.map(m => ({ email: m.email, name: m.name, role: m.role }))
}

export async function listLabels(db: Db, auth: ApiAuth) {
  const { labels } = await loadDirectory(db, auth)
  return labels.map(l => ({ name: l.name, color: l.color }))
}

export async function createLabel(db: Db, auth: ApiAuth, input: z.output<typeof v1CreateLabelSchema>) {
  const label = await createWorkspaceLabel(db, auth.userId, auth.workspaceId, input)
  return { name: label.name, color: label.color }
}

export async function listTasks(db: Db, auth: ApiAuth, query: V1TaskQuery): Promise<V1Task[]> {
  const directory = await loadDirectory(db, auth)
  const project = query.project ? await getProjectByKey(db, auth.userId, auth.workspaceId, query.project) : undefined
  const tasks = await listWorkspaceTasks(db, auth.userId, auth.workspaceId, {
    projectId: project?.id,
    status: query.status,
    assigneeId: directory.assigneeId(query.assignee) ?? undefined,
    labelId: directory.labelIds(query.label ? [query.label] : undefined)?.[0],
    q: query.q,
    limit: query.limit
  })
  return tasks.map(directory.compactTask)
}

async function detail(db: Db, auth: ApiAuth, task: Task, directory: Directory): Promise<V1TaskDetail> {
  const [comments, gitlab] = await Promise.all([
    listComments(db, auth.userId, auth.workspaceId, task.id),
    listGitlabItems(db, auth.userId, auth.workspaceId, { taskId: task.id, limit: 20 })
  ])
  return {
    ...directory.compactTask(task),
    description: task.description,
    comments: comments.map(c => ({ author: c.authorName, body: c.body, at: c.createdAt.toISOString() })),
    gitlab: gitlab.map((item) => {
      const { task: _task, ...rest } = compactGitlabItem(item)
      return rest
    })
  }
}

export async function getTask(db: Db, auth: ApiAuth, ref: string) {
  const directory = await loadDirectory(db, auth)
  return detail(db, auth, await getTaskByRef(db, auth.userId, auth.workspaceId, ref), directory)
}

export async function createTask(db: Db, auth: ApiAuth, input: V1CreateTask) {
  const directory = await loadDirectory(db, auth)
  const project = await getProjectByKey(db, auth.userId, auth.workspaceId, input.project)
  const task = await createWorkspaceTask(db, auth.userId, auth.workspaceId, {
    projectId: project.id,
    title: input.title,
    description: input.description,
    status: input.status,
    priority: input.priority,
    assigneeId: directory.assigneeId(input.assignee) ?? null,
    dueDate: input.due,
    labelIds: directory.labelIds(input.labels) ?? []
  })
  return detail(db, auth, task, directory)
}

export async function updateTask(db: Db, auth: ApiAuth, ref: string, input: V1UpdateTask) {
  const directory = await loadDirectory(db, auth)
  const task = await getTaskByRef(db, auth.userId, auth.workspaceId, ref)
  const changes: UpdateTaskInput = {
    title: input.title,
    description: input.description,
    status: input.status,
    priority: input.priority,
    assigneeId: directory.assigneeId(input.assignee),
    dueDate: input.due,
    labelIds: directory.labelIds(input.labels)
  }
  const defined = Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined))
  return detail(db, auth, await updateWorkspaceTask(db, auth.userId, auth.workspaceId, task.id, defined), directory)
}

export async function deleteTask(db: Db, auth: ApiAuth, ref: string) {
  const task = await getTaskByRef(db, auth.userId, auth.workspaceId, ref)
  await deleteWorkspaceTask(db, auth.userId, auth.workspaceId, task.id)
}

export async function addComment(db: Db, auth: ApiAuth, ref: string, body: string) {
  const task = await getTaskByRef(db, auth.userId, auth.workspaceId, ref)
  const comment = await addTaskComment(db, auth.userId, auth.workspaceId, task.id, body)
  return { author: comment.authorName, body: comment.body, at: comment.createdAt.toISOString() }
}

export async function listProjectGitlab(db: Db, auth: ApiAuth, key: string, query: V1GitlabQuery) {
  const project = await getProjectByKey(db, auth.userId, auth.workspaceId, key)
  const items = await listGitlabItems(db, auth.userId, auth.workspaceId, { projectId: project.id, kind: query.kind, limit: query.limit })
  const tasks = await listWorkspaceTasks(db, auth.userId, auth.workspaceId, { projectId: project.id, limit: 500 })
  const refById = new Map(tasks.map(t => [t.id, t.ref]))
  return items.map(item => compactGitlabItem(item, item.taskId ? refById.get(item.taskId) ?? null : null))
}
