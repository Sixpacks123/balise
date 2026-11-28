import { and, asc, eq, inArray, isNotNull, lte, ne, sql } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { GitlabSyncMode } from '#shared/schemas/gitlab'
import type { TaskStatus } from '#shared/schemas/tasks'
import type { Db } from '../db'
import { gitlabLinks, gitlabTaskIssues, projects, tasks, type GitlabIssueSnapshot } from '../db/schema'
import { requireRole } from './access'
import { logActivity } from './activity'
import { getLink, issueItem, issueSnapshot, upsertItems, type GitlabClient, type GitlabLink } from './gitlab'
import { createTask, getTask } from './tasks'

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]
type TaskIssue = typeof gitlabTaskIssues.$inferSelect
type LocalTask = { id: string, ref: string, title: string, description: string, status: TaskStatus, dueDate: string | null }
type Field = keyof GitlabIssueSnapshot
type Conflict = { field: Field, kept: unknown, lost: unknown }

export const gitlabPushChannel = 'gitlab_push'

const fields: Field[] = ['title', 'description', 'closed', 'dueDate']
// When both sides changed a field, GitLab keeps what developers write there; Balise keeps the planning.
const gitlabWins = new Set<Field>(['title', 'description', 'closed'])

function isClosed(status: TaskStatus) {
  return status === 'done' || status === 'canceled'
}

export function taskSnapshot(task: Omit<LocalTask, 'id' | 'ref'>): GitlabIssueSnapshot {
  return { title: task.title, description: task.description, closed: isClosed(task.status), dueDate: task.dueDate }
}

/** Three-way merge of one task and its issue, from the snapshot both sides last agreed on. */
export function mergeIssue(base: GitlabIssueSnapshot, local: GitlabIssueSnapshot, remote: GitlabIssueSnapshot) {
  const merged = { ...base }
  const conflicts: Conflict[] = []
  for (const field of fields) {
    const value = local[field] === base[field] ? remote[field] : remote[field] === base[field] || remote[field] === local[field] ? local[field] : undefined
    if (value !== undefined) {
      Object.assign(merged, { [field]: value })
      continue
    }
    const [kept, lost] = gitlabWins.has(field) ? [remote[field], local[field]] : [local[field], remote[field]]
    Object.assign(merged, { [field]: kept })
    conflicts.push({ field, kept, lost })
  }
  return { merged, conflicts }
}

export function changedFields(from: GitlabIssueSnapshot, to: GitlabIssueSnapshot): Partial<GitlabIssueSnapshot> {
  return Object.fromEntries(fields.filter(field => from[field] !== to[field]).map(field => [field, to[field]]))
}

async function loadTask(db: Db | Tx, workspaceId: string, taskId: string): Promise<LocalTask> {
  const [task] = await db
    .select({ id: tasks.id, key: projects.key, number: tasks.number, title: tasks.title, description: tasks.description, status: tasks.status, dueDate: tasks.dueDate })
    .from(tasks)
    .innerJoin(projects, and(eq(projects.id, tasks.projectId), eq(projects.workspaceId, workspaceId)))
    .where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.id, taskId)))
  if (!task) {
    throw createError({ status: 404, message: 'Task not found' })
  }
  const { key, number, ...rest } = task
  return { ...rest, ref: `${key}-${number}` }
}

// Writes what GitLab decided straight to the task, without queuing a push back.
async function applyToTask(tx: Tx, workspaceId: string, task: LocalTask, merged: GitlabIssueSnapshot, conflicts: Conflict[]) {
  const changes: Partial<Pick<LocalTask, 'title' | 'description' | 'status' | 'dueDate'>> = {
    ...(merged.title !== task.title && { title: merged.title }),
    ...(merged.description !== task.description && { description: merged.description }),
    ...(merged.dueDate !== task.dueDate && { dueDate: merged.dueDate }),
    ...(merged.closed !== isClosed(task.status) && { status: merged.closed ? 'done' : 'todo' })
  }
  if (Object.keys(changes).length) {
    await tx.update(tasks).set({ ...changes, updatedAt: new Date() }).where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.id, task.id)))
    await logActivity(tx, { workspaceId, actorId: null, entityType: 'task', entityId: task.id, action: 'updated', data: { ref: task.ref, title: merged.title, fields: Object.keys(changes), source: 'gitlab', ...(changes.status && { status: changes.status }) } })
  }
  if (conflicts.length) {
    await logActivity(tx, { workspaceId, actorId: null, entityType: 'task', entityId: task.id, action: 'gitlab_conflict', data: { ref: task.ref, conflicts } })
  }
}

async function notifyPush(tx: Db | Tx) {
  await tx.execute(sql`select pg_notify(${gitlabPushChannel}, '')`)
}

/** Called in the transaction of a task change: marks its issue for the next push, if the project syncs both ways. */
export async function queueTaskPush(tx: Db | Tx, workspaceId: string, taskId: string) {
  const twoWayLinks = tx.select({ id: gitlabLinks.id }).from(gitlabLinks).where(and(eq(gitlabLinks.workspaceId, workspaceId), eq(gitlabLinks.mode, 'two_way')))
  const queued = await tx
    .update(gitlabTaskIssues)
    .set({ pendingAt: new Date(), nextAttemptAt: new Date() })
    .where(and(eq(gitlabTaskIssues.workspaceId, workspaceId), eq(gitlabTaskIssues.taskId, taskId), inArray(gitlabTaskIssues.linkId, twoWayLinks)))
    .returning({ id: gitlabTaskIssues.id })
  if (queued.length) {
    await notifyPush(tx)
  }
}

async function pushTaskIssue(db: Db, client: GitlabClient, link: GitlabLink, issue: TaskIssue) {
  const startedAt = new Date()
  const task = await loadTask(db, link.workspaceId, issue.taskId)
  const remote = issueSnapshot(await client.getIssue(link.gitlabProjectId, issue.issueIid))
  const { merged, conflicts } = mergeIssue(issue.snapshot, taskSnapshot(task), remote)
  const outgoing = changedFields(remote, merged)
  const agreed = Object.keys(outgoing).length ? issueSnapshot(await client.updateIssue(link.gitlabProjectId, issue.issueIid, outgoing)) : remote
  const changedSince = sql`${gitlabTaskIssues.pendingAt} > ${startedAt.toISOString()}`
  await db.transaction(async (tx) => {
    await applyToTask(tx, link.workspaceId, task, merged, conflicts)
    await tx
      .update(gitlabTaskIssues)
      .set({
        snapshot: agreed,
        syncedAt: new Date(),
        attempts: 0,
        lastError: null,
        pendingAt: sql`case when ${changedSince} then ${gitlabTaskIssues.pendingAt} end`,
        nextAttemptAt: sql`case when ${changedSince} then ${gitlabTaskIssues.nextAttemptAt} end`
      })
      .where(and(eq(gitlabTaskIssues.workspaceId, link.workspaceId), eq(gitlabTaskIssues.id, issue.id)))
  })
}

// No workspace filter: the push job acts for no user, on every two-way link.
export async function pushPending(db: Db, client: GitlabClient, limit = 50) {
  const due = await db
    .select({ issue: gitlabTaskIssues, link: gitlabLinks })
    .from(gitlabTaskIssues)
    .innerJoin(gitlabLinks, and(eq(gitlabLinks.id, gitlabTaskIssues.linkId), eq(gitlabLinks.workspaceId, gitlabTaskIssues.workspaceId)))
    .where(and(isNotNull(gitlabTaskIssues.pendingAt), lte(gitlabTaskIssues.nextAttemptAt, new Date()), eq(gitlabLinks.mode, 'two_way')))
    .orderBy(asc(gitlabTaskIssues.nextAttemptAt))
    .limit(limit)
  let pushed = 0
  const failed: string[] = []
  for (const { issue, link } of due) {
    try {
      await pushTaskIssue(db, client, link, issue)
      pushed++
    } catch (error) {
      const { status, message = 'GitLab push failed' } = error as { status?: number, message?: string }
      failed.push(`${link.path}#${issue.issueIid}: ${message}`)
      if (status === 404) {
        await forgetIssue(db, link.workspaceId, issue, 'deleted')
        continue
      }
      await db
        .update(gitlabTaskIssues)
        .set({ attempts: issue.attempts + 1, lastError: message, nextAttemptAt: new Date(Date.now() + Math.min(2 ** issue.attempts, 60) * 60_000) })
        .where(and(eq(gitlabTaskIssues.workspaceId, link.workspaceId), eq(gitlabTaskIssues.id, issue.id)))
    }
  }
  return { pushed, failed }
}

async function forgetIssue(db: Db, workspaceId: string, issue: TaskIssue, reason: string) {
  await db.transaction(async (tx) => {
    const [row] = await tx.delete(gitlabTaskIssues).where(and(eq(gitlabTaskIssues.workspaceId, workspaceId), eq(gitlabTaskIssues.id, issue.id))).returning()
    if (row) {
      const task = await loadTask(tx, workspaceId, issue.taskId)
      await logActivity(tx, { workspaceId, actorId: null, entityType: 'task', entityId: issue.taskId, action: 'gitlab_issue_unlinked', data: { ref: task.ref, iid: issue.issueIid, reason } })
    }
  })
}

/** An issue read from a webhook or the catch-up job. Our own writes come back equal to the snapshot and stop here. */
export async function applyRemoteIssue(db: Db, link: GitlabLink, iid: number, remote: GitlabIssueSnapshot) {
  if (link.mode !== 'two_way') {
    return
  }
  const [issue] = await db.select().from(gitlabTaskIssues).where(and(eq(gitlabTaskIssues.workspaceId, link.workspaceId), eq(gitlabTaskIssues.linkId, link.id), eq(gitlabTaskIssues.issueIid, iid)))
  if (!issue || Object.keys(changedFields(issue.snapshot, remote)).length === 0) {
    return
  }
  const task = await loadTask(db, link.workspaceId, issue.taskId)
  const { merged, conflicts } = mergeIssue(issue.snapshot, taskSnapshot(task), remote)
  const outgoing = Object.keys(changedFields(remote, merged)).length > 0
  await db.transaction(async (tx) => {
    await applyToTask(tx, link.workspaceId, task, merged, conflicts)
    await tx
      .update(gitlabTaskIssues)
      .set({ snapshot: remote, syncedAt: new Date(), ...(outgoing && { pendingAt: new Date(), nextAttemptAt: new Date() }) })
      .where(and(eq(gitlabTaskIssues.workspaceId, link.workspaceId), eq(gitlabTaskIssues.id, issue.id)))
    if (outgoing) {
      await notifyPush(tx)
    }
  })
}

async function findLink(db: Db, workspaceId: string, projectId: string) {
  const [link] = await db.select().from(gitlabLinks).where(and(eq(gitlabLinks.workspaceId, workspaceId), eq(gitlabLinks.projectId, projectId)))
  return link
}

async function twoWayLink(db: Db, workspaceId: string, projectId: string) {
  const link = await findLink(db, workspaceId, projectId)
  if (link?.mode !== 'two_way') {
    throw createError({ status: 400, message: 'This project is not synced two-way with GitLab' })
  }
  return link
}

async function assertFree(db: Db, workspaceId: string, link: GitlabLink, taskId: string | null, iid: number | null) {
  const [taken] = await db
    .select({ taskId: gitlabTaskIssues.taskId, iid: gitlabTaskIssues.issueIid })
    .from(gitlabTaskIssues)
    .where(and(eq(gitlabTaskIssues.workspaceId, workspaceId), taskId ? eq(gitlabTaskIssues.taskId, taskId) : and(eq(gitlabTaskIssues.linkId, link.id), eq(gitlabTaskIssues.issueIid, iid!))))
  if (taken && taskId && taken.taskId === taskId) {
    throw createError({ status: 409, message: 'This task is already linked to a GitLab issue' })
  }
  if (taken) {
    throw createError({ status: 409, message: 'This GitLab issue is already linked to a task' })
  }
}

export async function getTaskIssue(db: Db, actorId: string, workspaceId: string, taskId: string) {
  const task = await getTask(db, actorId, workspaceId, taskId)
  const link = await findLink(db, workspaceId, task.projectId)
  const [issue] = await db
    .select({ iid: gitlabTaskIssues.issueIid, url: gitlabTaskIssues.url, pendingAt: gitlabTaskIssues.pendingAt, lastError: gitlabTaskIssues.lastError, syncedAt: gitlabTaskIssues.syncedAt })
    .from(gitlabTaskIssues)
    .where(and(eq(gitlabTaskIssues.workspaceId, workspaceId), eq(gitlabTaskIssues.taskId, taskId)))
  return {
    twoWay: link?.mode === 'two_way',
    issue: issue ? { iid: issue.iid, url: issue.url, pending: issue.pendingAt !== null, lastError: issue.lastError, syncedAt: issue.syncedAt } : null
  }
}

async function saveLink(db: Db, actorId: string, link: GitlabLink, task: LocalTask, issue: Parameters<typeof issueItem>[0], action: 'created' | 'linked' | 'imported') {
  const remote = issueSnapshot(issue)
  await db.transaction(async (tx) => {
    await tx.insert(gitlabTaskIssues).values({ workspaceId: link.workspaceId, linkId: link.id, taskId: task.id, issueIid: issue.iid, url: issue.web_url, snapshot: remote })
    await logActivity(tx, { workspaceId: link.workspaceId, actorId, entityType: 'task', entityId: task.id, action: 'gitlab_issue_linked', data: { ref: task.ref, iid: issue.iid, url: issue.web_url, how: action } })
    if (action === 'linked') {
      await applyToTask(tx, link.workspaceId, task, remote, [])
    }
  })
  await upsertItems(db, link, [issueItem(issue)])
}

export async function createTaskIssue(db: Db, client: GitlabClient, actorId: string, workspaceId: string, taskId: string) {
  await requireRole(db, workspaceId, actorId, 'member')
  const task = await getTask(db, actorId, workspaceId, taskId)
  const link = await twoWayLink(db, workspaceId, task.projectId)
  await assertFree(db, workspaceId, link, taskId, null)
  const issue = await client.createIssue(link.gitlabProjectId, taskSnapshot(task))
  await saveLink(db, actorId, link, task, issue, 'created')
  return getTaskIssue(db, actorId, workspaceId, taskId)
}

/** Links an existing issue: the task takes the issue's title, description, state and due date. */
export async function linkTaskIssue(db: Db, client: GitlabClient, actorId: string, workspaceId: string, taskId: string, iid: number) {
  await requireRole(db, workspaceId, actorId, 'member')
  const task = await getTask(db, actorId, workspaceId, taskId)
  const link = await twoWayLink(db, workspaceId, task.projectId)
  await assertFree(db, workspaceId, link, taskId, null)
  await assertFree(db, workspaceId, link, null, iid)
  const issue = await client.getIssue(link.gitlabProjectId, iid)
  await saveLink(db, actorId, link, task, issue, 'linked')
  return getTaskIssue(db, actorId, workspaceId, taskId)
}

/** The issue stays as it is in GitLab. */
export async function unlinkTaskIssue(db: Db, actorId: string, workspaceId: string, taskId: string) {
  await requireRole(db, workspaceId, actorId, 'member')
  const task = await getTask(db, actorId, workspaceId, taskId)
  await db.transaction(async (tx) => {
    const [row] = await tx.delete(gitlabTaskIssues).where(and(eq(gitlabTaskIssues.workspaceId, workspaceId), eq(gitlabTaskIssues.taskId, taskId))).returning()
    if (!row) {
      throw createError({ status: 404, message: 'Task is not linked to a GitLab issue' })
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'task', entityId: taskId, action: 'gitlab_issue_unlinked', data: { ref: task.ref, iid: row.issueIid } })
  })
}

export async function importIssue(db: Db, client: GitlabClient, actorId: string, workspaceId: string, projectId: string, iid: number) {
  await requireRole(db, workspaceId, actorId, 'member')
  const link = await twoWayLink(db, workspaceId, projectId)
  await assertFree(db, workspaceId, link, null, iid)
  const issue = await client.getIssue(link.gitlabProjectId, iid)
  const remote = issueSnapshot(issue)
  const task = await createTask(db, actorId, workspaceId, {
    projectId,
    parentId: null,
    title: remote.title.slice(0, 300),
    description: remote.description,
    status: remote.closed ? 'done' : 'todo',
    priority: 'none',
    assigneeId: null,
    dueDate: remote.dueDate,
    recurrence: null,
    labelIds: [],
    milestoneId: null,
    cycleId: null,
    releaseIds: []
  })
  await saveLink(db, actorId, link, task, issue, 'imported')
  return task
}

export async function setSyncMode(db: Db, client: GitlabClient, actorId: string, workspaceId: string, projectId: string, mode: GitlabSyncMode) {
  await requireRole(db, workspaceId, actorId, 'admin')
  const link = await findLink(db, workspaceId, projectId)
  if (!link) {
    throw createError({ status: 404, message: 'Project is not linked to GitLab' })
  }
  if (mode === 'two_way') {
    const [other] = await db.select({ id: gitlabLinks.id }).from(gitlabLinks).where(and(eq(gitlabLinks.gitlabProjectId, link.gitlabProjectId), eq(gitlabLinks.mode, 'two_way'), ne(gitlabLinks.id, link.id)))
    if (other) {
      throw createError({ status: 409, message: 'This GitLab project is already synced two-way from another Balise project' })
    }
    if (!(await client.tokenScopes()).includes('api')) {
      throw createError({ status: 400, message: 'The GitLab token needs the api scope to write to GitLab' })
    }
  }
  await db.transaction(async (tx) => {
    await tx.update(gitlabLinks).set({ mode }).where(and(eq(gitlabLinks.workspaceId, workspaceId), eq(gitlabLinks.id, link.id)))
    // Back to two-way: reconcile every linked task, since nothing was pushed in between.
    await tx
      .update(gitlabTaskIssues)
      .set(mode === 'two_way' ? { pendingAt: new Date(), nextAttemptAt: new Date() } : { pendingAt: null, nextAttemptAt: null })
      .where(and(eq(gitlabTaskIssues.workspaceId, workspaceId), eq(gitlabTaskIssues.linkId, link.id)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'gitlab', entityId: projectId, action: 'mode_changed', data: { path: link.path, mode } })
    if (mode === 'two_way') {
      await notifyPush(tx)
    }
  })
  return getLink(db, actorId, workspaceId, projectId)
}
