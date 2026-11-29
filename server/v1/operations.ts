import { eq } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type * as z from 'zod'
import { parseQuickTask, quickTaskSchema, resolveQuickTask, todayIn } from '#shared/quick-task'
import type { UpdateTaskInput } from '#shared/schemas/tasks'
import type { WebhookEvent } from '#shared/schemas/webhooks'
import type {
  v1StartTaskSchema, v1SubmitTaskSchema, v1TaskContext, v1TaskDetailQuerySchema, v1CreateCycleSchema, v1CreateLabelSchema, v1CreateMilestoneSchema, v1CreateProjectSchema, v1CreateReleaseSchema, V1CreateEpic, V1CreateTask, V1GitlabQuery, V1Task, V1TaskDetail,
  V1TaskQuery, V1UpdateEpic, V1UpdateTask, V1CreateTodo, V1UpdateTodo, v1UpdateMilestoneSchema, v1UpdateReleaseSchema,
  V1CreateMeeting, V1UpdateMeeting, v1DecideApprovalSchema, v1RequestApprovalSchema, V1CreateDecision, V1CreateRisk, V1UpdateDecision, V1UpdateRisk, V1CreateWebhook, V1UpdateWebhook
} from '#shared/schemas/v1'
import type { Db } from '../db'
import { workspaces } from '../db/schema'
import { addComment as addTaskComment, listComments } from '../services/comments'
import * as epicService from '../services/epics'
import { getHandoff } from '../services/handoffs'
import { agentOwnerId, takeTask, submitTask as submitWork } from '../services/agents'
import { getLink, listGitlabItems, listMyMergeRequests as listMine, type GitlabClient } from '../services/gitlab'
import { createTaskIssue, getTaskIssue, importIssue, linkTaskIssue, unlinkTaskIssue } from '../services/gitlab-issues'
import { createTaskMergeRequest } from '../services/gitlab-merge-requests'
import { publishGitlabRelease as publishRelease } from '../services/gitlab-releases'
import { createReminder } from '../services/notifications'
import { generateReleaseNotes } from '../services/release-notes'
import { listTaskRelations, markDuplicate as markTaskDuplicate, relateTasks, unrelateTasks } from '../services/task-relations'
import { createLabel as createWorkspaceLabel, listLabels as listWorkspaceLabels } from '../services/labels'
import { listMembers as listWorkspaceMembers } from '../services/members'
import * as meetingService from '../services/meetings'
import * as planning from '../services/planning'
import * as registers from '../services/registers'
import { listProjectSummaries } from '../services/project-summaries'
import { createProject as createWorkspaceProject, getProject, getProjectByKey, listProjects as listWorkspaceProjects, type Project } from '../services/projects'
import { createTask as createWorkspaceTask, deleteTask as deleteWorkspaceTask, getTask as getWorkspaceTask, getTaskByRef, listTasks as listWorkspaceTasks, updateTask as updateWorkspaceTask, type Task } from '../services/tasks'
import * as approvalService from '../services/approvals'
import { getProjectRole } from '../services/access'
import * as todos from '../services/todos'
import * as webhookService from '../services/webhooks'
import type { ApiAuth } from '../services/tokens'

export type { ApiAuth }

/** Agents need manage access to plan, label, delete or publish; a person's token is only limited by their role. */
export function requireManage(auth: ApiAuth) {
  if (auth.agent && auth.agent !== 'manage') {
    throw createError({ status: 403, message: 'This agent may not plan, label, delete or publish: its owner can give it manage access in Balise' })
  }
}

type Directory = Awaited<ReturnType<typeof loadDirectory>>

type Epic = Awaited<ReturnType<typeof epicService.listEpics>>[number]

function findEpic(epics: Epic[], value: string, missing: 400 | 404 = 400) {
  const byId = epics.find(epic => epic.id === value)
  if (byId) {
    return byId
  }
  const byTitle = epics.filter(epic => epic.title.toLowerCase() === value.toLowerCase())
  if (byTitle.length > 1) {
    throw createError({ status: 400, message: `Several epics are titled ${value}, use an id: ${byTitle.map(epic => epic.id).join(', ')}` })
  }
  if (!byTitle[0]) {
    throw createError({ status: missing, message: `Unknown epic ${value}. Epics: ${epics.map(epic => epic.title).join(', ') || 'none'}` })
  }
  return byTitle[0]
}

function epicId(epics: Epic[], value: string | null | undefined) {
  return value === undefined || value === null ? value : findEpic(epics, value).id
}

async function loadDirectory(db: Db, auth: ApiAuth) {
  const [members, labels, milestones, cycles, releases, epics] = await Promise.all([
    listWorkspaceMembers(db, auth.userId, auth.workspaceId),
    listWorkspaceLabels(db, auth.userId, auth.workspaceId),
    planning.listMilestones(db, auth.userId, auth.workspaceId),
    planning.listCycles(db, auth.userId, auth.workspaceId),
    planning.listReleases(db, auth.userId, auth.workspaceId),
    epicService.listEpics(db, auth.userId, auth.workspaceId)
  ])
  const epicTitleById = new Map(epics.map(epic => [epic.id, epic.title]))
  const emailById = new Map(members.map(m => [m.userId, m.email]))
  const labelById = new Map(labels.map(l => [l.id, l.name]))
  const planningNameById = new Map([...milestones, ...cycles, ...releases].map(item => [item.id, item.name]))
  const planningItems = { milestone: milestones, cycle: cycles, release: releases }

  function compactTask(task: Task): V1Task {
    return {
      ref: task.ref,
      parent: task.parentRef,
      title: task.title,
      status: task.status,
      priority: task.priority,
      assignee: task.assigneeId ? emailById.get(task.assigneeId) ?? null : null,
      due: task.dueDate,
      repeat: task.recurrence,
      labels: task.labelIds.flatMap(id => labelById.get(id) ?? []),
      milestone: task.milestoneId ? planningNameById.get(task.milestoneId) ?? null : null,
      cycle: task.cycleId ? planningNameById.get(task.cycleId) ?? null : null,
      epic: task.epicId ? epicTitleById.get(task.epicId) ?? null : null,
      releases: task.releaseIds.flatMap(id => planningNameById.get(id) ?? []),
      blockedBy: task.blockedBy.map(blocker => blocker.ref),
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

  function planningId(kind: keyof typeof planningItems, projectId: string | undefined, name: string): string
  function planningId(kind: keyof typeof planningItems, projectId: string | undefined, name: string | null | undefined): string | null | undefined
  function planningId(kind: keyof typeof planningItems, projectId: string | undefined, name: string | null | undefined) {
    if (name === undefined || name === null) {
      return name
    }
    if (!projectId) {
      throw createError({ status: 400, message: `Filtering by ${kind} requires a project` })
    }
    const candidates = planningItems[kind].filter(item => item.projectId === projectId || item.projectId === null)
    const item = candidates.find(c => c.name.toLowerCase() === name.toLowerCase())
    if (!item) {
      throw createError({ status: 400, message: `Unknown ${kind} ${name}. Available: ${candidates.map(c => c.name).join(', ') || 'none'}` })
    }
    return item.id
  }

  return {
    members,
    labels,
    milestones,
    compactTask,
    assigneeId,
    labelIds,
    planningId,
    email: (id: string | null) => id ? emailById.get(id) ?? null : null,
    planningName: (id: string | null) => id ? planningNameById.get(id) ?? null : null,
    epicId: (projectId: string, value: string | null | undefined) => epicId(epics.filter(epic => epic.projectId === projectId), value)
  }
}

function compactGitlabItem(item: Awaited<ReturnType<typeof listGitlabItems>>[number], taskRef: string | null = null) {
  const compact = { kind: item.kind, id: item.externalId, title: item.title, state: item.state, ref: item.ref, task: taskRef, url: item.url, updated: item.updatedAt.toISOString() }
  return item.kind === 'merge_request'
    ? { ...compact, draft: item.draft, reviewers: item.reviewers.map(person => person.username), pipeline: item.pipeline?.status ?? null, mergeStatus: item.mergeStatus }
    : compact
}

function compactProject(project: Project) {
  return { key: project.key, name: project.name, description: project.description, kind: project.kind, archived: project.archivedAt !== null }
}

export async function me(db: Db, auth: ApiAuth) {
  const { members } = await loadDirectory(db, auth)
  const [workspace] = await db.select({ name: workspaces.name }).from(workspaces).where(eq(workspaces.id, auth.workspaceId))
  const self = members.find(m => m.userId === auth.userId)!
  const ownerId = auth.agent && await agentOwnerId(db, auth.workspaceId, auth.userId)
  return {
    workspace: workspace!.name,
    user: self.agent ? self.name : self.email,
    owner: ownerId ? members.find(m => m.userId === ownerId)?.email ?? null : null,
    role: auth.role,
    scopes: auth.scopes,
    agent: auth.agent
  }
}

export async function listProjects(db: Db, auth: ApiAuth) {
  const [projects, summaries, members] = await Promise.all([
    listWorkspaceProjects(db, auth.userId, auth.workspaceId),
    listProjectSummaries(db, auth.userId, auth.workspaceId),
    listWorkspaceMembers(db, auth.userId, auth.workspaceId)
  ])
  const summaryOf = new Map(summaries.map(summary => [summary.projectId, summary]))
  const emailOf = new Map(members.map(member => [member.userId, member.email]))
  return projects.map((project) => {
    const summary = summaryOf.get(project.id)!
    return {
      ...compactProject(project),
      lead: project.leadId ? emailOf.get(project.leadId) ?? null : null,
      ...summary.progress,
      overdue: summary.overdue,
      health: summary.health,
      next: summary.nextDue,
      lastActivity: summary.lastActivityAt.toISOString()
    }
  })
}

export async function createProject(db: Db, auth: ApiAuth, input: z.output<typeof v1CreateProjectSchema>) {
  requireManage(auth)
  return compactProject(await createWorkspaceProject(db, auth.userId, auth.workspaceId, input))
}

export async function listMembers(db: Db, auth: ApiAuth) {
  const { members } = await loadDirectory(db, auth)
  return members.map(m => ({ email: m.email, name: m.name, role: m.role, agent: m.agent }))
}

export async function listLabels(db: Db, auth: ApiAuth) {
  const { labels } = await loadDirectory(db, auth)
  return labels.map(l => ({ name: l.name, color: l.color }))
}

export async function createLabel(db: Db, auth: ApiAuth, input: z.output<typeof v1CreateLabelSchema>) {
  requireManage(auth)
  const label = await createWorkspaceLabel(db, auth.userId, auth.workspaceId, input)
  return { name: label.name, color: label.color }
}

/** A page of tasks; next is the cursor of the following page, null on the last one. */
export async function listTasks(db: Db, auth: ApiAuth, query: V1TaskQuery): Promise<{ tasks: Partial<V1Task>[], next: string | null }> {
  const directory = await loadDirectory(db, auth)
  const project = query.project ? await getProjectByKey(db, auth.userId, auth.workspaceId, query.project) : undefined
  const parent = query.parent ? await getTaskByRef(db, auth.userId, auth.workspaceId, query.parent) : undefined
  const tasks = await listWorkspaceTasks(db, auth.userId, auth.workspaceId, {
    projectId: project?.id,
    parentId: parent?.id,
    status: query.status,
    assigneeId: directory.assigneeId(query.assignee) ?? undefined,
    labelId: directory.labelIds(query.label ? [query.label] : undefined)?.[0],
    milestoneId: directory.planningId('milestone', project?.id, query.milestone) ?? undefined,
    cycleId: directory.planningId('cycle', project?.id, query.cycle) ?? undefined,
    releaseId: directory.planningId('release', project?.id, query.release) ?? undefined,
    q: query.q,
    limit: query.limit + 1,
    offset: Number(query.cursor ?? 0)
  })
  const fields = query.fields && new Set(['ref', ...query.fields])
  const page = tasks.slice(0, query.limit).map(directory.compactTask)
  return {
    tasks: fields ? page.map(task => Object.fromEntries(Object.entries(task).filter(([key]) => fields.has(key)))) : page,
    next: tasks.length > query.limit ? String(Number(query.cursor ?? 0) + query.limit) : null
  }
}

async function parentId(db: Db, auth: ApiAuth, ref: string | null | undefined) {
  if (ref === undefined || ref === null) {
    return ref
  }
  return (await getTaskByRef(db, auth.userId, auth.workspaceId, ref)).id
}

async function detail(db: Db, auth: ApiAuth, task: Task, directory: Directory, commentLimit = 20, commentsSince?: Date): Promise<V1TaskDetail> {
  const [subtasks, comments, gitlab, { issue }, relations] = await Promise.all([
    listWorkspaceTasks(db, auth.userId, auth.workspaceId, { parentId: task.id, limit: 200 }),
    listComments(db, auth.userId, auth.workspaceId, task.id),
    listGitlabItems(db, auth.userId, auth.workspaceId, { taskId: task.id, limit: 20 }),
    getTaskIssue(db, auth.userId, auth.workspaceId, task.id),
    listTaskRelations(db, auth.userId, auth.workspaceId, task.id)
  ])
  const recent = commentsSince ? comments.filter(comment => comment.createdAt > commentsSince) : comments
  return {
    ...directory.compactTask(task),
    description: task.description,
    subtasks: subtasks.map(t => ({ ref: t.ref, title: t.title, status: t.status })),
    blocks: task.blocks.map(blocked => blocked.ref),
    comments: (commentLimit ? recent.slice(-commentLimit) : []).map(c => ({ author: c.authorName, body: c.body, at: c.createdAt.toISOString() })),
    commentCount: comments.length,
    gitlab: gitlab.map((item) => {
      const { task: _task, ...rest } = compactGitlabItem(item)
      return rest
    }),
    issue: compactIssue(issue),
    related: relations.related.map(t => t.ref),
    duplicateOf: relations.duplicateOf?.ref ?? null,
    duplicates: relations.duplicates.map(t => t.ref)
  }
}

function compactIssue(issue: Awaited<ReturnType<typeof getTaskIssue>>['issue']) {
  return issue && { iid: issue.iid, url: issue.url, pending: issue.pending, error: issue.lastError }
}

/** The task with its latest handoff first, and only the comments written after it: the earlier ones are what it sums up. */
async function detailWithHandoff(db: Db, auth: ApiAuth, task: Task, directory: Directory, commentLimit?: number) {
  const handoff = await getHandoff(db, auth.userId, auth.workspaceId, task.id)
  const result = await detail(db, auth, task, directory, commentLimit, handoff?.updatedAt)
  return {
    handoff: handoff && { done: handoff.done, files: handoff.files, remaining: handoff.remaining, risks: handoff.risks, author: handoff.authorName, at: handoff.updatedAt.toISOString() },
    ...result
  }
}

export async function getTask(db: Db, auth: ApiAuth, ref: string, query: z.output<typeof v1TaskDetailQuerySchema> = { comments: 20 }) {
  const directory = await loadDirectory(db, auth)
  return detail(db, auth, await getTaskByRef(db, auth.userId, auth.workspaceId, ref), directory, query.comments)
}

/** Everything an agent needs to work on a task, in one call: the latest handoff, the task, its parent, blockers, epic, branch and merge request, and the labels it may use. */
export async function getTaskContext(db: Db, auth: ApiAuth, ref: string): Promise<z.output<typeof v1TaskContext>> {
  const directory = await loadDirectory(db, auth)
  const task = await getTaskByRef(db, auth.userId, auth.workspaceId, ref)
  const [result, project, parent, epic] = await Promise.all([
    detailWithHandoff(db, auth, task, directory, 10),
    getProject(db, auth.userId, auth.workspaceId, task.projectId),
    task.parentId ? getWorkspaceTask(db, auth.userId, auth.workspaceId, task.parentId) : null,
    task.epicId ? epicService.getEpic(db, auth.userId, auth.workspaceId, task.epicId) : null
  ])
  const mergeRequest = result.gitlab.find(item => item.kind === 'merge_request' && item.state === 'opened')
  return {
    ...result,
    branch: mergeRequest?.ref ?? null,
    mergeRequest: mergeRequest?.url ?? null,
    project: { key: project.key, name: project.name },
    parentTask: parent && { ref: parent.ref, title: parent.title, status: parent.status, description: parent.description },
    blockers: task.blockedBy.map(blocker => ({ ref: blocker.ref, title: blocker.title, status: blocker.status })),
    epicDetail: epic && { title: epic.title, description: epic.description },
    workspaceLabels: directory.labels.map(label => label.name)
  }
}

/** The fields read out of quick, checked by Zod, with names resolved in the workspace and the project. */
/** Members who may be assigned in the project: the others have no access to it. */
async function assignableMembers(db: Db, auth: ApiAuth, projectId: string, members: Directory['members']) {
  const roles = await Promise.all(members.map(member => getProjectRole(db, auth.workspaceId, projectId, member.userId)))
  return members.filter((_, index) => roles[index])
}

async function quickFields(db: Db, directory: Directory, auth: ApiAuth, projectId: string, input: V1CreateTask & { quick: string }) {
  const parsed = quickTaskSchema.safeParse(parseQuickTask(input.quick, todayIn(input.timeZone), input.locale))
  if (!parsed.success) {
    throw createError({ status: 400, message: parsed.error.issues.map(issue => issue.message).join(', ') })
  }
  const quick = parsed.data
  const { assigneeId, labelIds, milestoneId, unresolved } = resolveQuickTask(quick, {
    selfId: auth.userId,
    members: quick.assignee ? await assignableMembers(db, auth, projectId, directory.members) : [],
    labels: directory.labels,
    milestones: directory.milestones.filter(milestone => milestone.projectId === projectId || milestone.projectId === null)
  })
  if (unresolved.length) {
    throw createError({ status: 400, message: `Nothing or several match ${unresolved.join(', ')} in quick. Use list_members (with access to the project), list_labels or get_roadmap for the names` })
  }
  return { title: quick.title, priority: quick.priority, dueDate: quick.due, assigneeId, labelIds, milestoneId }
}

export async function createTask(db: Db, auth: ApiAuth, input: V1CreateTask) {
  const directory = await loadDirectory(db, auth)
  const project = await getProjectByKey(db, auth.userId, auth.workspaceId, input.project)
  const quick = input.quick ? await quickFields(db, directory, auth, project.id, { ...input, quick: input.quick }) : null
  const labelIds = directory.labelIds(input.labels) ?? []
  const task = await createWorkspaceTask(db, auth.userId, auth.workspaceId, {
    projectId: project.id,
    parentId: await parentId(db, auth, input.parent) ?? null,
    title: quick?.title ?? input.title!,
    description: input.description,
    status: input.status,
    priority: quick?.priority ?? input.priority,
    assigneeId: quick?.assigneeId ?? directory.assigneeId(input.assignee) ?? null,
    dueDate: quick?.dueDate ?? input.due,
    recurrence: input.repeat,
    labelIds: [...new Set([...labelIds, ...quick?.labelIds ?? []])],
    milestoneId: quick?.milestoneId ?? directory.planningId('milestone', project.id, input.milestone) ?? null,
    cycleId: directory.planningId('cycle', project.id, input.cycle) ?? null,
    epicId: directory.epicId(project.id, input.epic) ?? null,
    releaseIds: input.releases.map(name => directory.planningId('release', project.id, name))
  })
  return detail(db, auth, task, directory)
}

export async function updateTask(db: Db, auth: ApiAuth, ref: string, input: V1UpdateTask) {
  const directory = await loadDirectory(db, auth)
  const task = await getTaskByRef(db, auth.userId, auth.workspaceId, ref)
  const changes: UpdateTaskInput = {
    parentId: await parentId(db, auth, input.parent),
    title: input.title,
    description: input.description,
    status: input.status,
    priority: input.priority,
    assigneeId: directory.assigneeId(input.assignee),
    dueDate: input.due,
    recurrence: input.repeat,
    labelIds: directory.labelIds(input.labels),
    milestoneId: directory.planningId('milestone', task.projectId, input.milestone),
    cycleId: directory.planningId('cycle', task.projectId, input.cycle),
    epicId: directory.epicId(task.projectId, input.epic),
    releaseIds: input.releases?.map(name => directory.planningId('release', task.projectId, name)),
    blockedByIds: input.blockedBy && await Promise.all(input.blockedBy.map(async ref => (await getTaskByRef(db, auth.userId, auth.workspaceId, ref)).id))
  }
  const defined = Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined))
  return detail(db, auth, await updateWorkspaceTask(db, auth.userId, auth.workspaceId, task.id, defined), directory)
}

export async function deleteTask(db: Db, auth: ApiAuth, ref: string) {
  requireManage(auth)
  const task = await getTaskByRef(db, auth.userId, auth.workspaceId, ref)
  await deleteWorkspaceTask(db, auth.userId, auth.workspaceId, task.id)
}

async function taskPair(db: Db, auth: ApiAuth, ref: string, other: string) {
  const [task, target] = await Promise.all([getTaskByRef(db, auth.userId, auth.workspaceId, ref), getTaskByRef(db, auth.userId, auth.workspaceId, other)])
  return { task, target }
}

export async function relateTask(db: Db, auth: ApiAuth, ref: string, other: string) {
  const { task, target } = await taskPair(db, auth, ref, other)
  await relateTasks(db, auth.userId, auth.workspaceId, task.id, target.id)
  return getTask(db, auth, ref)
}

export async function unrelateTask(db: Db, auth: ApiAuth, ref: string, other: string) {
  const { task, target } = await taskPair(db, auth, ref, other)
  await unrelateTasks(db, auth.userId, auth.workspaceId, task.id, target.id)
  return getTask(db, auth, ref)
}

export async function markDuplicate(db: Db, auth: ApiAuth, ref: string, original: string) {
  const { task, target } = await taskPair(db, auth, ref, original)
  await markTaskDuplicate(db, auth.userId, auth.workspaceId, task.id, target.id)
  return getTask(db, auth, ref)
}

export async function addComment(db: Db, auth: ApiAuth, ref: string, body: string) {
  const task = await getTaskByRef(db, auth.userId, auth.workspaceId, ref)
  const comment = await addTaskComment(db, auth.userId, auth.workspaceId, task.id, body)
  return { author: comment.authorName, body: comment.body, at: comment.createdAt.toISOString() }
}

export async function createGitlabIssue(db: Db, client: GitlabClient, auth: ApiAuth, ref: string) {
  const task = await getTaskByRef(db, auth.userId, auth.workspaceId, ref)
  return compactIssue((await createTaskIssue(db, client, auth.userId, auth.workspaceId, task.id)).issue)!
}

export async function linkGitlabIssue(db: Db, client: GitlabClient, auth: ApiAuth, ref: string, iid: number) {
  const task = await getTaskByRef(db, auth.userId, auth.workspaceId, ref)
  return compactIssue((await linkTaskIssue(db, client, auth.userId, auth.workspaceId, task.id, iid)).issue)!
}

export async function createGitlabMergeRequest(db: Db, client: GitlabClient, auth: ApiAuth, ref: string) {
  const task = await getTaskByRef(db, auth.userId, auth.workspaceId, ref)
  return createTaskMergeRequest(db, client, auth.userId, auth.workspaceId, task.id)
}

/** Takes the task, then opens its branch and draft merge request in a project synced two-way, unless one is open. */
export async function startTask(db: Db, client: GitlabClient, auth: ApiAuth, ref: string, input: z.output<typeof v1StartTaskSchema>) {
  const directory = await loadDirectory(db, auth)
  const found = await getTaskByRef(db, auth.userId, auth.workspaceId, ref)
  const task = await takeTask(db, auth.userId, auth.workspaceId, found.id, input)
  const result = await detailWithHandoff(db, auth, task, directory)
  const open = result.gitlab.find(item => item.kind === 'merge_request' && item.state === 'opened')
  if (open) {
    return { ...result, branch: open.ref, mergeRequest: open.url }
  }
  const link = await getLink(db, auth.userId, auth.workspaceId, task.projectId)
  if (link?.mode !== 'two_way') {
    return { ...result, branch: null, mergeRequest: null }
  }
  const mergeRequest = await createTaskMergeRequest(db, client, auth.userId, auth.workspaceId, task.id)
  return { ...result, branch: mergeRequest.branch, mergeRequest: mergeRequest.url }
}

export async function submitTask(db: Db, auth: ApiAuth, ref: string, input: z.output<typeof v1SubmitTaskSchema>) {
  const directory = await loadDirectory(db, auth)
  const task = await getTaskByRef(db, auth.userId, auth.workspaceId, ref)
  const items = await listGitlabItems(db, auth.userId, auth.workspaceId, { taskId: task.id, kind: 'merge_request', limit: 5 })
  const mergeRequest = items.find(item => item.state === 'opened')?.url ?? null
  return detail(db, auth, await submitWork(db, auth.userId, auth.workspaceId, task.id, input, mergeRequest), directory)
}

export async function unlinkGitlabIssue(db: Db, auth: ApiAuth, ref: string) {
  requireManage(auth)
  const task = await getTaskByRef(db, auth.userId, auth.workspaceId, ref)
  await unlinkTaskIssue(db, auth.userId, auth.workspaceId, task.id)
}

export async function importGitlabIssue(db: Db, client: GitlabClient, auth: ApiAuth, key: string, iid: number) {
  const directory = await loadDirectory(db, auth)
  const project = await getProjectByKey(db, auth.userId, auth.workspaceId, key)
  return detail(db, auth, await importIssue(db, client, auth.userId, auth.workspaceId, project.id, iid), directory)
}

export async function listProjectGitlab(db: Db, auth: ApiAuth, key: string, query: V1GitlabQuery) {
  const project = await getProjectByKey(db, auth.userId, auth.workspaceId, key)
  const items = await listGitlabItems(db, auth.userId, auth.workspaceId, { projectId: project.id, kind: query.kind, limit: query.limit })
  const tasks = await listWorkspaceTasks(db, auth.userId, auth.workspaceId, { projectId: project.id, limit: 500 })
  const refById = new Map(tasks.map(t => [t.id, t.ref]))
  return items.map(item => compactGitlabItem(item, item.taskId ? refById.get(item.taskId) ?? null : null))
}

export async function listMyMergeRequests(db: Db, auth: ApiAuth) {
  const { linked, mergeRequests } = await listMine(db, auth.userId, auth.workspaceId)
  if (!linked) {
    throw createError({ status: 400, message: 'Link your GitLab account in your Balise profile first' })
  }
  return mergeRequests.map(m => ({
    id: m.externalId,
    project: m.projectKey,
    title: m.title,
    draft: m.draft,
    branch: m.ref,
    target: m.targetBranch,
    author: m.author,
    reviewers: m.reviewers.map(person => person.username),
    pipeline: m.pipeline?.status ?? null,
    mergeStatus: m.mergeStatus,
    roles: [...m.reviewing ? ['reviewer' as const] : [], ...m.assigned ? ['assignee' as const] : [], ...m.authored ? ['author' as const] : []],
    task: m.task?.ref ?? null,
    url: m.url,
    opened: m.openedAt?.toISOString() ?? null,
    updated: m.updatedAt.toISOString()
  }))
}

type PlanningItem = { id: string, projectId: string, name: string }

function findByName<T extends PlanningItem>(items: T[], kind: string, name: string) {
  const item = items.find(i => i.name.toLowerCase() === name.toLowerCase())
  if (!item) {
    throw createError({ status: 404, message: `Unknown ${kind} ${name}. Available: ${items.map(i => i.name).join(', ') || 'none'}` })
  }
  return item
}

function compactMilestone(m: Omit<Awaited<ReturnType<typeof planning.listMilestones>>[number], 'health' | 'horizon'> & { health?: planning.Health | null }) {
  return { name: m.name, description: m.description, target: m.targetDate, closed: m.closedAt !== null, ...m.progress, health: m.health ?? null }
}

function compactCycle(c: Awaited<ReturnType<typeof planning.listCycles>>[number]) {
  return { name: c.name, start: c.startDate, end: c.endDate, shared: c.projectId === null, ...c.progress }
}

type ReleaseRow = Omit<Awaited<ReturnType<typeof planning.listReleases>>[number], 'gitlabUrl' | 'gitlabPublishable' | 'health' | 'horizon'> & { gitlabUrl?: string | null, health?: planning.Health | null }

function compactRelease(r: ReleaseRow) {
  return { name: r.name, description: r.description, target: r.targetDate, released: r.releasedAt?.toISOString() ?? null, gitlab: r.gitlabUrl ?? null, ...r.progress, health: r.health ?? null }
}

export async function getRoadmap(db: Db, auth: ApiAuth, key: string) {
  const project = await getProjectByKey(db, auth.userId, auth.workspaceId, key)
  const [milestones, cycles, releases] = await Promise.all([
    planning.listMilestones(db, auth.userId, auth.workspaceId, project.id),
    planning.listCycles(db, auth.userId, auth.workspaceId, project.id),
    planning.listReleases(db, auth.userId, auth.workspaceId, project.id)
  ])
  return { milestones: milestones.map(compactMilestone), cycles: cycles.map(compactCycle), releases: releases.map(compactRelease) }
}

export async function createMilestone(db: Db, auth: ApiAuth, key: string, input: z.output<typeof v1CreateMilestoneSchema>) {
  requireManage(auth)
  const project = await getProjectByKey(db, auth.userId, auth.workspaceId, key)
  const row = await planning.createMilestone(db, auth.userId, auth.workspaceId, { projectId: project.id, name: input.name, description: input.description, targetDate: input.target })
  return compactMilestone({ ...row, progress: { total: 0, done: 0 } })
}

export async function updateMilestone(db: Db, auth: ApiAuth, key: string, name: string, input: z.output<typeof v1UpdateMilestoneSchema>) {
  requireManage(auth)
  const project = await getProjectByKey(db, auth.userId, auth.workspaceId, key)
  const milestone = findByName(await planning.listMilestones(db, auth.userId, auth.workspaceId, project.id), 'milestone', name)
  const row = await planning.updateMilestone(db, auth.userId, auth.workspaceId, milestone.id, { description: input.description, targetDate: input.target, closed: input.closed })
  return compactMilestone({ ...row, progress: milestone.progress })
}

export async function createCycle(db: Db, auth: ApiAuth, key: string, input: z.output<typeof v1CreateCycleSchema>) {
  requireManage(auth)
  const project = await getProjectByKey(db, auth.userId, auth.workspaceId, key)
  const row = await planning.createCycle(db, auth.userId, auth.workspaceId, { projectId: project.id, name: input.name, startDate: input.start, endDate: input.end })
  return compactCycle({ ...row, progress: { total: 0, done: 0 } })
}

export async function createRelease(db: Db, auth: ApiAuth, key: string, input: z.output<typeof v1CreateReleaseSchema>) {
  requireManage(auth)
  const project = await getProjectByKey(db, auth.userId, auth.workspaceId, key)
  const row = await planning.createRelease(db, auth.userId, auth.workspaceId, { projectId: project.id, name: input.name, description: input.description, targetDate: input.target })
  return compactRelease({ ...row, progress: { total: 0, done: 0 } })
}

export async function updateRelease(db: Db, auth: ApiAuth, key: string, name: string, input: z.output<typeof v1UpdateReleaseSchema>) {
  requireManage(auth)
  const project = await getProjectByKey(db, auth.userId, auth.workspaceId, key)
  const release = findByName(await planning.listReleases(db, auth.userId, auth.workspaceId, project.id), 'release', name)
  const row = await planning.updateRelease(db, auth.userId, auth.workspaceId, release.id, { description: input.description, targetDate: input.target, released: input.released, notes: input.notes })
  return compactRelease({ ...row, gitlabUrl: release.gitlabUrl, progress: release.progress })
}

export async function getReleaseNotes(db: Db, auth: ApiAuth, key: string, name: string, options: { locale: 'en' | 'fr', refs: boolean }) {
  const project = await getProjectByKey(db, auth.userId, auth.workspaceId, key)
  const release = findByName(await planning.listReleases(db, auth.userId, auth.workspaceId, project.id), 'release', name)
  const { markdown } = await generateReleaseNotes(db, auth.userId, auth.workspaceId, release.id, options)
  return { release: release.name, saved: release.notes, draft: markdown }
}

export async function publishGitlabRelease(db: Db, client: GitlabClient, auth: ApiAuth, key: string, name: string) {
  requireManage(auth)
  const project = await getProjectByKey(db, auth.userId, auth.workspaceId, key)
  const release = findByName(await planning.listReleases(db, auth.userId, auth.workspaceId, project.id), 'release', name)
  await publishRelease(db, client, auth.userId, auth.workspaceId, release.id)
  return compactRelease(findByName(await planning.listReleases(db, auth.userId, auth.workspaceId, project.id), 'release', name))
}

export async function remindTask(db: Db, auth: ApiAuth, ref: string, at: string) {
  const task = await getTaskByRef(db, auth.userId, auth.workspaceId, ref)
  const reminder = await createReminder(db, auth.userId, auth.workspaceId, task.id, new Date(at))
  return { task: task.ref, at: reminder.remindAt.toISOString() }
}

type Label = Awaited<ReturnType<typeof listWorkspaceLabels>>[number]

function compactEpic(epic: Epic, epics: Epic[], labels: Label[]) {
  return {
    id: epic.id,
    title: epic.title,
    status: epic.status,
    parent: epics.find(parent => parent.id === epic.parentId)?.title ?? null,
    labels: labels.filter(label => epic.labelIds.includes(label.id)).map(label => label.name),
    ...epic.progress
  }
}

function epicLabelIds(labels: Label[], names: string[] | undefined) {
  return names?.map((name) => {
    const label = labels.find(l => l.name.toLowerCase() === name.toLowerCase())
    if (!label) {
      throw createError({ status: 400, message: `Unknown label ${name}. Labels: ${labels.map(l => l.name).join(', ') || 'none'}` })
    }
    return label.id
  })
}

async function loadEpics(db: Db, auth: ApiAuth, key: string) {
  const project = await getProjectByKey(db, auth.userId, auth.workspaceId, key)
  const [epics, labels] = await Promise.all([
    epicService.listEpics(db, auth.userId, auth.workspaceId, project.id),
    listWorkspaceLabels(db, auth.userId, auth.workspaceId)
  ])
  return { project, epics, labels }
}

export async function listEpics(db: Db, auth: ApiAuth, key: string) {
  const { epics, labels } = await loadEpics(db, auth, key)
  return epics.map(epic => compactEpic(epic, epics, labels))
}

async function epicDetail(db: Db, auth: ApiAuth, key: string, id: string) {
  const [{ epics, labels }, epic] = await Promise.all([
    loadEpics(db, auth, key),
    epicService.getEpic(db, auth.userId, auth.workspaceId, id)
  ])
  return {
    ...compactEpic(epic, epics, labels),
    description: epic.description,
    epics: epics.filter(child => child.parentId === epic.id).map(child => child.title),
    tasks: epic.tasks.map(task => ({ ref: task.ref, title: task.title, status: task.status }))
  }
}

export async function getEpic(db: Db, auth: ApiAuth, key: string, value: string) {
  const { epics } = await loadEpics(db, auth, key)
  return epicDetail(db, auth, key, findEpic(epics, value, 404).id)
}

export async function createEpic(db: Db, auth: ApiAuth, key: string, input: V1CreateEpic) {
  requireManage(auth)
  const { project, epics, labels } = await loadEpics(db, auth, key)
  const { parent, labels: names, ...fields } = input
  const row = await epicService.createEpic(db, auth.userId, auth.workspaceId, {
    ...fields,
    projectId: project.id,
    parentId: epicId(epics, parent) ?? null,
    labelIds: epicLabelIds(labels, names) ?? []
  })
  return epicDetail(db, auth, key, row.id)
}

export async function updateEpic(db: Db, auth: ApiAuth, key: string, value: string, input: V1UpdateEpic) {
  requireManage(auth)
  const { epics, labels } = await loadEpics(db, auth, key)
  const { parent, labels: names, ...fields } = input
  const changes = { ...fields, parentId: epicId(epics, parent), labelIds: epicLabelIds(labels, names) }
  const defined = Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== undefined))
  const row = await epicService.updateEpic(db, auth.userId, auth.workspaceId, findEpic(epics, value, 404).id, defined)
  return epicDetail(db, auth, key, row.id)
}

type Meeting = Awaited<ReturnType<typeof meetingService.listMeetings>>[number]
type MeetingDetail = Awaited<ReturnType<typeof meetingService.getMeeting>>

function compactMeeting(meeting: Meeting, emailOf: (id: string | null) => string | null) {
  return {
    id: meeting.id,
    title: meeting.title,
    start: meeting.startsAt.toISOString(),
    minutes: meeting.durationMinutes,
    location: meeting.location,
    participants: meeting.participantIds.flatMap(id => emailOf(id) ?? []),
    guests: meeting.guests,
    agenda: meeting.agenda
  }
}

function meetingDetail(meeting: MeetingDetail, emailOf: (id: string | null) => string | null) {
  return {
    ...compactMeeting(meeting, emailOf),
    notes: meeting.notes,
    actions: meeting.actions.map(action => ({ text: action.text, title: action.title, assignee: emailOf(action.assigneeId), due: action.due, task: action.task?.ref ?? null }))
  }
}

async function meetingContext(db: Db, auth: ApiAuth, key: string) {
  const [project, members] = await Promise.all([getProjectByKey(db, auth.userId, auth.workspaceId, key), listWorkspaceMembers(db, auth.userId, auth.workspaceId)])
  const emailById = new Map(members.map(member => [member.userId, member.email]))
  const userIds = (emails: string[] | undefined) => emails?.map((email) => {
    const member = email === 'me' ? members.find(m => m.userId === auth.userId) : members.find(m => m.email === email)
    if (!member) {
      throw createError({ status: 400, message: `No member with email ${email}` })
    }
    return member.userId
  })
  return { project, emailOf: (id: string | null) => id ? emailById.get(id) ?? null : null, userIds }
}

/** A meeting id given under a project key must belong to that project. */
async function meetingIn(db: Db, auth: ApiAuth, projectId: string, id: string) {
  if (await meetingService.meetingProjectId(db, auth.userId, auth.workspaceId, id) !== projectId) {
    throw createError({ status: 404, message: 'Meeting not found' })
  }
}

export async function listMeetings(db: Db, auth: ApiAuth, key: string) {
  const { project, emailOf } = await meetingContext(db, auth, key)
  return (await meetingService.listMeetings(db, auth.userId, auth.workspaceId, project.id)).map(meeting => compactMeeting(meeting, emailOf))
}

export async function getMeeting(db: Db, auth: ApiAuth, key: string, id: string) {
  const { project, emailOf } = await meetingContext(db, auth, key)
  await meetingIn(db, auth, project.id, id)
  return meetingDetail(await meetingService.getMeeting(db, auth.userId, auth.workspaceId, id), emailOf)
}

export async function createMeeting(db: Db, auth: ApiAuth, key: string, input: V1CreateMeeting) {
  const { project, emailOf, userIds } = await meetingContext(db, auth, key)
  const meeting = await meetingService.createMeeting(db, auth.userId, auth.workspaceId, {
    projectId: project.id,
    title: input.title,
    startsAt: new Date(input.start),
    durationMinutes: input.minutes,
    location: input.location,
    participantIds: userIds(input.participants) ?? [],
    guests: input.guests,
    agenda: input.agenda,
    notes: input.notes
  })
  return meetingDetail(meeting, emailOf)
}

export async function updateMeeting(db: Db, auth: ApiAuth, key: string, id: string, input: V1UpdateMeeting) {
  const { project, emailOf, userIds } = await meetingContext(db, auth, key)
  await meetingIn(db, auth, project.id, id)
  const changes = {
    title: input.title,
    startsAt: input.start === undefined ? undefined : new Date(input.start),
    durationMinutes: input.minutes,
    location: input.location,
    participantIds: userIds(input.participants),
    guests: input.guests,
    agenda: input.agenda,
    notes: input.notes
  }
  const defined = Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined))
  return meetingDetail(await meetingService.updateMeeting(db, auth.userId, auth.workspaceId, id, defined), emailOf)
}

export async function meetingToTasks(db: Db, auth: ApiAuth, key: string, id: string, actions: string[]) {
  const { project, emailOf } = await meetingContext(db, auth, key)
  await meetingIn(db, auth, project.id, id)
  return meetingDetail(await meetingService.createMeetingTasks(db, auth.userId, auth.workspaceId, id, actions), emailOf)
}

type Risk = Awaited<ReturnType<typeof registers.listRisks>>[number]
type Decision = Awaited<ReturnType<typeof registers.listDecisions>>[number]

function compactRisk(risk: Omit<Risk, 'mitigationTaskRef'> & { mitigationTaskRef?: string | null }, directory: Directory) {
  return {
    id: risk.id,
    title: risk.title,
    description: risk.description,
    probability: risk.probability,
    impact: risk.impact,
    criticality: risk.criticality,
    status: risk.status,
    owner: directory.email(risk.ownerId),
    mitigation: risk.mitigation,
    task: risk.mitigationTaskRef ?? null,
    review: risk.reviewDate,
    milestone: directory.planningName(risk.milestoneId),
    release: directory.planningName(risk.releaseId)
  }
}

function compactDecision(decision: Decision, directory: Directory) {
  return {
    id: decision.id,
    title: decision.title,
    context: decision.context,
    decision: decision.decision,
    date: decision.decidedOn,
    decider: directory.email(decision.deciderId),
    status: decision.status,
    supersededBy: decision.supersededById,
    tasks: decision.tasks.map(task => task.ref)
  }
}

async function loadRegister(db: Db, auth: ApiAuth, key: string) {
  const [project, directory] = await Promise.all([getProjectByKey(db, auth.userId, auth.workspaceId, key), loadDirectory(db, auth)])
  return { project, directory }
}

function riskFields(input: V1UpdateRisk, projectId: string, directory: Directory) {
  return {
    title: input.title,
    description: input.description,
    probability: input.probability,
    impact: input.impact,
    ownerId: directory.assigneeId(input.owner),
    mitigation: input.mitigation,
    status: input.status,
    reviewDate: input.review,
    milestoneId: directory.planningId('milestone', projectId, input.milestone),
    releaseId: directory.planningId('release', projectId, input.release)
  }
}

export async function listRisks(db: Db, auth: ApiAuth, key: string) {
  const { project, directory } = await loadRegister(db, auth, key)
  return (await registers.listRisks(db, auth.userId, auth.workspaceId, project.id)).map(risk => compactRisk(risk, directory))
}

export async function createRisk(db: Db, auth: ApiAuth, key: string, input: V1CreateRisk) {
  requireManage(auth)
  const { project, directory } = await loadRegister(db, auth, key)
  const risk = await registers.createRisk(db, auth.userId, auth.workspaceId, {
    projectId: project.id,
    title: input.title,
    description: input.description,
    probability: input.probability,
    impact: input.impact,
    ownerId: directory.assigneeId(input.owner) ?? null,
    mitigation: input.mitigation,
    status: input.status,
    reviewDate: input.review,
    milestoneId: directory.planningId('milestone', project.id, input.milestone) ?? null,
    releaseId: directory.planningId('release', project.id, input.release) ?? null
  })
  return compactRisk(risk, directory)
}

export async function updateRisk(db: Db, auth: ApiAuth, key: string, id: string, input: V1UpdateRisk) {
  requireManage(auth)
  const { project, directory } = await loadRegister(db, auth, key)
  await riskOf(db, auth, project.id, id, directory)
  const changes = Object.fromEntries(Object.entries(riskFields(input, project.id, directory)).filter(([, value]) => value !== undefined))
  await registers.updateRisk(db, auth.userId, auth.workspaceId, id, changes)
  return riskOf(db, auth, project.id, id, directory)
}

export async function riskToTask(db: Db, auth: ApiAuth, key: string, id: string) {
  requireManage(auth)
  const { project, directory } = await loadRegister(db, auth, key)
  await riskOf(db, auth, project.id, id, directory)
  await registers.createRiskTask(db, auth.userId, auth.workspaceId, id)
  return riskOf(db, auth, project.id, id, directory)
}

async function riskOf(db: Db, auth: ApiAuth, projectId: string, id: string, directory: Directory) {
  const risk = (await registers.listRisks(db, auth.userId, auth.workspaceId, projectId)).find(row => row.id === id)
  if (!risk) {
    throw createError({ status: 404, message: 'Risk not found' })
  }
  return compactRisk(risk, directory)
}

function taskIds(db: Db, auth: ApiAuth, refs: string[]) {
  return Promise.all(refs.map(async ref => (await getTaskByRef(db, auth.userId, auth.workspaceId, ref)).id))
}

function decisionFields(input: V1UpdateDecision, directory: Directory) {
  return {
    title: input.title,
    context: input.context,
    decision: input.decision,
    decidedOn: input.date,
    deciderId: directory.assigneeId(input.decider),
    status: input.status,
    supersededById: input.supersededBy
  }
}

export async function listDecisions(db: Db, auth: ApiAuth, key: string) {
  const { project, directory } = await loadRegister(db, auth, key)
  return (await registers.listDecisions(db, auth.userId, auth.workspaceId, project.id)).map(decision => compactDecision(decision, directory))
}

export async function createDecision(db: Db, auth: ApiAuth, key: string, input: V1CreateDecision) {
  requireManage(auth)
  const { project, directory } = await loadRegister(db, auth, key)
  const decision = await registers.createDecision(db, auth.userId, auth.workspaceId, {
    projectId: project.id,
    title: input.title,
    context: input.context,
    decision: input.decision,
    decidedOn: input.date,
    deciderId: directory.assigneeId(input.decider) ?? null,
    status: input.status,
    supersededById: input.supersededBy,
    taskIds: await taskIds(db, auth, input.tasks)
  })
  return compactDecision(decision, directory)
}

export async function updateDecision(db: Db, auth: ApiAuth, key: string, id: string, input: V1UpdateDecision) {
  requireManage(auth)
  const { project, directory } = await loadRegister(db, auth, key)
  if (!(await registers.listDecisions(db, auth.userId, auth.workspaceId, project.id)).some(decision => decision.id === id)) {
    throw createError({ status: 404, message: 'Decision not found' })
  }
  const changes = { ...decisionFields(input, directory), taskIds: input.tasks && await taskIds(db, auth, input.tasks) }
  const defined = Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined))
  return compactDecision(await registers.updateDecision(db, auth.userId, auth.workspaceId, id, defined), directory)
}

function compactTodo(todo: Awaited<ReturnType<typeof todos.createTodo>>) {
  return { id: todo.id, title: todo.title, notes: todo.notes, due: todo.dueDate, done: todo.doneAt !== null }
}

export async function listTodos(db: Db, auth: ApiAuth, done: boolean) {
  return (await todos.listTodos(db, auth.userId, auth.workspaceId, { done })).map(compactTodo)
}

export async function createTodo(db: Db, auth: ApiAuth, input: V1CreateTodo) {
  return compactTodo(await todos.createTodo(db, auth.userId, auth.workspaceId, { title: input.title, notes: input.notes, dueDate: input.due }))
}

export async function updateTodo(db: Db, auth: ApiAuth, id: string, input: V1UpdateTodo) {
  return compactTodo(await todos.updateTodo(db, auth.userId, auth.workspaceId, id, { title: input.title, notes: input.notes, dueDate: input.due, done: input.done }))
}

/** Approval requests of a task, latest first, approvers and requester by email. */
export async function listTaskApprovals(db: Db, auth: ApiAuth, ref: string) {
  const task = await getTaskByRef(db, auth.userId, auth.workspaceId, ref)
  const [members, approvals] = await Promise.all([
    listWorkspaceMembers(db, auth.userId, auth.workspaceId),
    approvalService.listApprovals(db, auth.userId, auth.workspaceId, task.id)
  ])
  const email = (userId: string | null) => members.find(member => member.userId === userId)?.email ?? null
  return approvals.map(approval => ({
    id: approval.id,
    status: approval.status,
    mode: approval.mode,
    requester: email(approval.requestedById),
    message: approval.message,
    created: approval.createdAt.toISOString(),
    approvers: approval.reviewers.map(reviewer => ({ email: email(reviewer.userId) ?? '', decision: reviewer.decision, comment: reviewer.comment, decided: reviewer.decidedAt?.toISOString() ?? null }))
  }))
}

export async function requestTaskApproval(db: Db, auth: ApiAuth, ref: string, input: z.output<typeof v1RequestApprovalSchema>) {
  const [task, members] = await Promise.all([
    getTaskByRef(db, auth.userId, auth.workspaceId, ref),
    listWorkspaceMembers(db, auth.userId, auth.workspaceId)
  ])
  const reviewerIds = input.approvers.map((email) => {
    const member = members.find(item => item.email === email)
    if (!member) {
      throw createError({ status: 400, message: `No member with email ${email}` })
    }
    return member.userId
  })
  await approvalService.requestApproval(db, auth.userId, auth.workspaceId, task.id, { reviewerIds, message: input.message, mode: input.mode, restartOnChange: input.restartOnChange })
  return (await listTaskApprovals(db, auth, ref))[0]!
}

/** Decides on the pending request of the task, as one of its approvers. */
export async function decideTaskApproval(db: Db, auth: ApiAuth, ref: string, input: z.output<typeof v1DecideApprovalSchema>) {
  const task = await getTaskByRef(db, auth.userId, auth.workspaceId, ref)
  const approvals = await approvalService.listApprovals(db, auth.userId, auth.workspaceId, task.id)
  const pending = approvals.find(approval => approval.status === 'pending')
  if (!pending) {
    throw createError({ status: 409, message: `${task.ref} has no pending approval` })
  }
  await approvalService.decideApproval(db, auth.userId, auth.workspaceId, pending.id, input)
  return (await listTaskApprovals(db, auth, ref))[0]!
}

export async function listPendingApprovals(db: Db, auth: ApiAuth) {
  const approvals = await approvalService.listPendingApprovals(db, auth.userId, auth.workspaceId)
  return approvals.map(approval => ({ ref: approval.ref, title: approval.title, requester: approval.requesterName, message: approval.message, since: approval.createdAt.toISOString() }))
}

/** Subjects of webhook payloads, in the compact form of the API, read with the rights of `auth`. */
export async function webhookSubjects(db: Db, auth: ApiAuth) {
  const [directory, projects, releases] = await Promise.all([
    loadDirectory(db, auth),
    listWorkspaceProjects(db, auth.userId, auth.workspaceId, { includeArchived: true }),
    planning.listReleases(db, auth.userId, auth.workspaceId)
  ])
  return {
    actor: (userId: string | null) => (userId && directory.members.find(m => m.userId === userId)?.email) || null,
    async tasks(ids: string[]) {
      const found = new Map<string, { projectId: string, task: V1Task }>()
      for (let start = 0; start < ids.length; start += 500) {
        for (const task of await listWorkspaceTasks(db, auth.userId, auth.workspaceId, { ids: ids.slice(start, start + 500), limit: 500 })) {
          found.set(task.id, { projectId: task.projectId, task: directory.compactTask(task) })
        }
      }
      return found
    },
    async comment(taskId: string, commentId: string) {
      const comment = (await listComments(db, auth.userId, auth.workspaceId, taskId)).find(c => c.id === commentId)
      return comment && { author: comment.authorName, body: comment.body, at: comment.createdAt.toISOString() }
    },
    release(releaseId: string) {
      const release = releases.find(r => r.id === releaseId)
      return release && { projectId: release.projectId, project: projects.find(p => p.id === release.projectId)?.key ?? null, release: compactRelease(release) }
    }
  }
}

type WebhookRow = Awaited<ReturnType<typeof webhookService.listWebhooks>>[number]
type DeliveryRow = Awaited<ReturnType<typeof webhookService.listDeliveries>>[number]

async function projectKeys(db: Db, auth: ApiAuth) {
  const projects = await listWorkspaceProjects(db, auth.userId, auth.workspaceId, { includeArchived: true })
  return {
    keys: (ids: string[]) => ids.flatMap(id => projects.find(p => p.id === id)?.key ?? []),
    ids: (keys: string[]) => keys.map((key) => {
      const project = projects.find(p => p.key === key.toUpperCase())
      if (!project) {
        throw createError({ status: 400, message: `Unknown project ${key}. Projects: ${projects.map(p => p.key).join(', ')}` })
      }
      return project.id
    })
  }
}

function compactWebhook(webhook: WebhookRow, keys: (ids: string[]) => string[]) {
  return { id: webhook.id, name: webhook.name, url: webhook.url, events: webhook.events as WebhookEvent[], projects: keys(webhook.projectIds), enabled: webhook.enabled, failures: webhook.failureCount, disabledReason: webhook.disabledReason }
}

function compactDelivery(delivery: DeliveryRow) {
  return { id: delivery.id, event: delivery.event, status: delivery.status, attempts: delivery.attempts, http: delivery.responseStatus, ms: delivery.durationMs, error: delivery.error, at: delivery.createdAt.toISOString(), next: delivery.status === 'pending' ? delivery.nextAttemptAt?.toISOString() ?? null : null }
}

export async function listWebhooks(db: Db, auth: ApiAuth) {
  const [webhooks, projects] = await Promise.all([webhookService.listWebhooks(db, auth.userId, auth.workspaceId), projectKeys(db, auth)])
  return webhooks.map(webhook => compactWebhook(webhook, projects.keys))
}

export async function createWebhook(db: Db, auth: ApiAuth, config: webhookService.WebhookConfig, input: V1CreateWebhook) {
  const projects = await projectKeys(db, auth)
  const { projects: keys, ...fields } = input
  const { secret, ...webhook } = await webhookService.createWebhook(db, auth.userId, auth.workspaceId, config, { ...fields, projectIds: projects.ids(keys) })
  return { ...compactWebhook(webhook, projects.keys), secret }
}

export async function updateWebhook(db: Db, auth: ApiAuth, config: webhookService.WebhookConfig, id: string, input: V1UpdateWebhook) {
  const projects = await projectKeys(db, auth)
  const { projects: keys, ...fields } = input
  const webhook = await webhookService.updateWebhook(db, auth.userId, auth.workspaceId, config, id, { ...fields, ...(keys && { projectIds: projects.ids(keys) }) })
  return compactWebhook(webhook, projects.keys)
}

export function deleteWebhook(db: Db, auth: ApiAuth, id: string) {
  return webhookService.deleteWebhook(db, auth.userId, auth.workspaceId, id)
}

export async function listWebhookDeliveries(db: Db, auth: ApiAuth, id: string) {
  return (await webhookService.listDeliveries(db, auth.userId, auth.workspaceId, id)).map(compactDelivery)
}

export async function testWebhook(db: Db, auth: ApiAuth, config: webhookService.WebhookConfig, id: string) {
  return compactDelivery(await webhookService.testWebhook(db, auth.userId, auth.workspaceId, config, id))
}
