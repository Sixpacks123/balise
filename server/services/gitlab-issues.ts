import { and, asc, eq, getTableColumns, inArray, isNotNull, lte, ne, notExists, sql } from 'drizzle-orm'
import type { AnyPgColumn } from 'drizzle-orm/pg-core'
import { createError } from 'nuxt/server'
import type { GitlabImportFilter, GitlabSyncMode } from '#shared/schemas/gitlab'
import type { CreateTaskInput, TaskPriority, TaskStatus } from '#shared/schemas/tasks'
import type { Db, Tx } from '../db'
import { gitlabIssueQueue, gitlabLinks, gitlabSkippedIssues, gitlabTaskIssues, labels, members, milestones, projects, taskLabels, tasks, users, type GitlabIssueSnapshot } from '../db/schema'
import { requireProjectRole } from './access'
import { logActivity } from './activity'
import { syncComments } from './gitlab-comments'
import { getLink, issueItem, issueSnapshot, upsertItems, type GitlabClient, type GitlabIssue, type GitlabLink } from './gitlab'
import { getTask, insertTask, scheduleNextOccurrenceOf, setLabels } from './tasks'

type TaskIssue = typeof gitlabTaskIssues.$inferSelect
type LocalTask = {
  id: string
  projectId: string
  ref: string
  title: string
  description: string
  status: TaskStatus
  dueDate: string | null
  priority: TaskPriority
  assigneeId: string | null
  milestoneId: string | null
  labelIds: string[]
}
type Field = keyof GitlabIssueSnapshot
type Conflict = { field: Field, kept: unknown, lost: unknown }

export const gitlabPushChannel = 'gitlab_push'

const fields: Field[] = ['title', 'description', 'closed', 'dueDate', 'assignee', 'labels', 'priority', 'milestone']
// When both sides changed a field, GitLab keeps what developers write there; Balise keeps the planning.
const gitlabWins = new Set<Field>(['title', 'description', 'closed', 'labels'])

const emptySnapshot: GitlabIssueSnapshot = { title: '', description: '', closed: false, dueDate: null, assignee: null, labels: [], priority: null, milestone: null }

// Snapshots saved before a field was synced lack it.
function normalize(snapshot: Partial<GitlabIssueSnapshot>): GitlabIssueSnapshot {
  return { ...emptySnapshot, ...snapshot }
}

// GitLab matches label and milestone names without case.
function same(field: Field, a: unknown, b: unknown) {
  if (field === 'labels') {
    const key = (names: unknown) => JSON.stringify((names as string[]).map(name => name.toLowerCase()).sort())
    return key(a) === key(b)
  }
  if (field === 'milestone') {
    return (a as string | null)?.toLowerCase() === (b as string | null)?.toLowerCase()
  }
  return a === b
}

function isClosed(status: TaskStatus) {
  return status === 'done' || status === 'canceled'
}

/** Balise users with a GitLab account, labels and milestones, to translate a task to GitLab and back. */
type Directory = {
  gitlabUserOf: Map<string, number>
  userOfGitlab: Map<number, string>
  labels: { id: string, name: string }[]
  milestones: { id: string, name: string }[]
}

async function loadDirectory(db: Db | Tx, workspaceId: string, projectId: string): Promise<Directory> {
  const [people, labelRows, milestoneRows] = await Promise.all([
    db
      .select({ userId: members.userId, gitlabUserId: users.gitlabUserId })
      .from(members)
      .innerJoin(users, eq(users.id, members.userId))
      .where(and(eq(members.workspaceId, workspaceId), ne(members.role, 'guest'), isNotNull(users.gitlabUserId))),
    db.select({ id: labels.id, name: labels.name }).from(labels).where(eq(labels.workspaceId, workspaceId)),
    db.select({ id: milestones.id, name: milestones.name }).from(milestones).where(and(eq(milestones.workspaceId, workspaceId), eq(milestones.projectId, projectId)))
  ])
  return {
    gitlabUserOf: new Map(people.map(p => [p.userId, p.gitlabUserId!])),
    userOfGitlab: new Map(people.map(p => [p.gitlabUserId!, p.userId])),
    labels: labelRows,
    milestones: milestoneRows
  }
}

/**
 * The task in GitLab terms. An assignee GitLab cannot know (no GitLab account) or Balise cannot know (no Balise account)
 * keeps the agreed value, so neither side erases the other.
 */
export function taskSnapshot(task: Omit<LocalTask, 'id' | 'ref' | 'projectId'>, directory: Directory, base: GitlabIssueSnapshot): GitlabIssueSnapshot {
  const unknownRemote = base.assignee !== null && !directory.userOfGitlab.has(base.assignee)
  const assignee = task.assigneeId ? directory.gitlabUserOf.get(task.assigneeId) ?? base.assignee : unknownRemote ? base.assignee : null
  return {
    title: task.title,
    description: task.description,
    closed: isClosed(task.status),
    dueDate: task.dueDate,
    assignee,
    labels: task.labelIds.flatMap(id => directory.labels.find(label => label.id === id)?.name ?? []).sort(),
    priority: task.priority === 'none' ? null : task.priority,
    milestone: task.milestoneId ? directory.milestones.find(milestone => milestone.id === task.milestoneId)?.name ?? null : null
  }
}

/** Three-way merge of one task and its issue, from the snapshot both sides last agreed on. */
export function mergeIssue(base: GitlabIssueSnapshot, local: GitlabIssueSnapshot, remote: GitlabIssueSnapshot) {
  const merged = { ...base }
  const conflicts: Conflict[] = []
  for (const field of fields) {
    const [b, l, r] = [base[field], local[field], remote[field]]
    if (same(field, l, b) || same(field, l, r)) {
      Object.assign(merged, { [field]: r })
    } else if (same(field, r, b)) {
      Object.assign(merged, { [field]: l })
    } else {
      const [kept, lost] = gitlabWins.has(field) ? [r, l] : [l, r]
      Object.assign(merged, { [field]: kept })
      conflicts.push({ field, kept, lost })
    }
  }
  return { merged, conflicts }
}

export function changedFields(from: GitlabIssueSnapshot, to: GitlabIssueSnapshot): Partial<GitlabIssueSnapshot> {
  return Object.fromEntries(fields.filter(field => !same(field, from[field], to[field])).map(field => [field, to[field]]))
}

async function loadTask(db: Db | Tx, workspaceId: string, taskId: string, lock = false): Promise<LocalTask> {
  const query = db
    .select({
      id: tasks.id,
      projectId: tasks.projectId,
      key: projects.key,
      number: tasks.number,
      title: tasks.title,
      description: tasks.description,
      status: tasks.status,
      dueDate: tasks.dueDate,
      priority: tasks.priority,
      assigneeId: tasks.assigneeId,
      milestoneId: tasks.milestoneId
    })
    .from(tasks)
    .innerJoin(projects, and(eq(projects.id, tasks.projectId), eq(projects.workspaceId, workspaceId)))
    .where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.id, taskId)))
  const [task] = lock ? await query.for('update', { of: tasks }) : await query
  if (!task) {
    throw createError({ status: 404, message: 'Task not found' })
  }
  const labelRows = await db.select({ id: taskLabels.labelId }).from(taskLabels).where(and(eq(taskLabels.workspaceId, workspaceId), eq(taskLabels.taskId, taskId)))
  const { key, number, ...rest } = task
  return { ...rest, ref: `${key}-${number}`, labelIds: labelRows.map(row => row.id) }
}

function isUniqueViolation(error: unknown) {
  const { code, cause } = error as { code?: string, cause?: { code?: string } }
  return code === '23505' || cause?.code === '23505'
}

async function labelIdsFor(tx: Tx, workspaceId: string, directory: Directory, names: string[]) {
  const ids: string[] = []
  for (const name of names) {
    const known = directory.labels.find(label => label.name.toLowerCase() === name.toLowerCase())
    if (known) {
      ids.push(known.id)
      continue
    }
    const [created] = await tx.insert(labels).values({ workspaceId, name, color: 'neutral' }).returning({ id: labels.id })
    await logActivity(tx, { workspaceId, actorId: null, entityType: 'label', entityId: created!.id, action: 'created', data: { name, source: 'gitlab' } })
    directory.labels.push({ id: created!.id, name })
    ids.push(created!.id)
  }
  return ids
}

async function milestoneIdFor(tx: Tx, workspaceId: string, projectId: string, directory: Directory, name: string | null) {
  if (!name) {
    return null
  }
  const known = directory.milestones.find(milestone => milestone.name.toLowerCase() === name.toLowerCase())
  if (known) {
    return known.id
  }
  const [created] = await tx.insert(milestones).values({ workspaceId, projectId, name: name.slice(0, 100) }).returning({ id: milestones.id })
  await logActivity(tx, { workspaceId, actorId: null, entityType: 'milestone', entityId: created!.id, action: 'created', data: { name, source: 'gitlab' } })
  return created!.id
}

/**
 * Writes the merge result straight to the task, without queuing a push back. Labels and milestones GitLab knows and
 * Balise does not are created. `read` is the task the merge was computed from: a field edited since then keeps its
 * newer value and goes out with the next push.
 */
async function applyToTask(tx: Tx, workspaceId: string, read: LocalTask, result: GitlabIssueSnapshot, conflicts: Conflict[], base: GitlabIssueSnapshot) {
  const task = await loadTask(tx, workspaceId, read.id, true)
  const directory = await loadDirectory(tx, workspaceId, task.projectId)
  const [before, now] = [taskSnapshot(read, directory, base), taskSnapshot(task, directory, base)]
  const merged = Object.fromEntries(fields.map(field => [field, same(field, before[field], now[field]) ? result[field] : now[field]])) as GitlabIssueSnapshot
  const differs = (field: Field) => !same(field, merged[field], now[field])
  const changes: Partial<Omit<LocalTask, 'id' | 'ref' | 'projectId' | 'labelIds'>> = {
    ...(differs('title') && { title: merged.title }),
    ...(differs('description') && { description: merged.description }),
    ...(differs('dueDate') && { dueDate: merged.dueDate }),
    ...(differs('closed') && { status: merged.closed ? 'done' : 'todo' }),
    ...(differs('priority') && { priority: merged.priority ?? 'none' }),
    ...(differs('assignee') && { assigneeId: merged.assignee === null ? null : directory.userOfGitlab.get(merged.assignee) ?? null }),
    ...(differs('milestone') && { milestoneId: await milestoneIdFor(tx, workspaceId, task.projectId, directory, merged.milestone) })
  }
  const changed = [...Object.keys(changes), ...(differs('labels') ? ['labelIds'] : [])]
  if (Object.keys(changes).length) {
    await tx.update(tasks).set({ ...changes, updatedAt: new Date() }).where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.id, task.id)))
  }
  if (differs('labels')) {
    await setLabels(tx, workspaceId, task.id, await labelIdsFor(tx, workspaceId, directory, merged.labels))
  }
  if (changed.length) {
    await logActivity(tx, { workspaceId, actorId: null, entityType: 'task', entityId: task.id, action: 'updated', data: { ref: task.ref, title: merged.title, fields: changed, source: 'gitlab', ...(changes.status && { status: changes.status }) } })
    if (changes.status === 'done') {
      await scheduleNextOccurrenceOf(tx, null, workspaceId, task.id)
    }
  }
  if (conflicts.length) {
    await logActivity(tx, { workspaceId, actorId: null, entityType: 'task', entityId: task.id, action: 'gitlab_conflict', data: { ref: task.ref, conflicts } })
  }
}

/** A task in the trash keeps its issue, but nothing syncs either way until it is restored. */
function notTrashed(db: Db | Tx, taskId: AnyPgColumn) {
  return notExists(db.select({ one: sql`1` }).from(tasks).where(and(eq(tasks.id, taskId), isNotNull(tasks.deletedAt))))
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
  const directory = await loadDirectory(db, link.workspaceId, task.projectId)
  const base = normalize(issue.snapshot)
  const current = await client.getIssue(link.gitlabProjectId, issue.issueIid)
  const remote = issueSnapshot(current)
  const { merged, conflicts } = mergeIssue(base, taskSnapshot(task, directory, base), remote)
  const outgoing = changedFields(remote, merged)
  const written = Object.keys(outgoing).length ? await client.updateIssue(link.gitlabProjectId, issue.issueIid, outgoing, merged) : current
  const agreed = issueSnapshot(written)
  const changedSince = sql`${gitlabTaskIssues.pendingAt} > ${startedAt.toISOString()}`
  await db.transaction(async (tx) => {
    await applyToTask(tx, link.workspaceId, task, merged, conflicts, base)
    await tx
      .update(gitlabTaskIssues)
      .set({
        snapshot: agreed,
        remoteUpdatedAt: new Date(written.updated_at),
        syncedAt: new Date(),
        attempts: 0,
        lastError: null,
        pendingAt: sql`case when ${changedSince} then ${gitlabTaskIssues.pendingAt} end`,
        nextAttemptAt: sql`case when ${changedSince} then ${gitlabTaskIssues.nextAttemptAt} end`
      })
      .where(and(eq(gitlabTaskIssues.workspaceId, link.workspaceId), eq(gitlabTaskIssues.id, issue.id)))
  })
  await syncComments(db, client, link, issue)
}

// No workspace filter: the push job acts for no user, on every two-way link.
export async function pushPending(db: Db, client: GitlabClient, limit = 50) {
  const due = await db
    .select({ issue: gitlabTaskIssues, link: gitlabLinks })
    .from(gitlabTaskIssues)
    .innerJoin(gitlabLinks, and(eq(gitlabLinks.id, gitlabTaskIssues.linkId), eq(gitlabLinks.workspaceId, gitlabTaskIssues.workspaceId)))
    .where(and(isNotNull(gitlabTaskIssues.pendingAt), lte(gitlabTaskIssues.nextAttemptAt, new Date()), eq(gitlabLinks.mode, 'two_way'), notTrashed(db, gitlabTaskIssues.taskId)))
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
      // GitLab also answers 404 when the token lost access to the project: only a readable project proves the issue is gone.
      if (status === 404 && await client.getProject(String(link.gitlabProjectId)).then(() => true, () => false)) {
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

/**
 * An issue read from a webhook or the catch-up job. Our own writes come back equal to the snapshot and stop here;
 * a late webhook or a list read before our last write is older than what we have and stops too.
 */
export async function applyRemoteIssue(db: Db, link: GitlabLink, iid: number, remote: GitlabIssueSnapshot, updatedAt: Date) {
  if (link.mode !== 'two_way') {
    return
  }
  const [issue] = await db
    .select()
    .from(gitlabTaskIssues)
    .where(and(eq(gitlabTaskIssues.workspaceId, link.workspaceId), eq(gitlabTaskIssues.linkId, link.id), eq(gitlabTaskIssues.issueIid, iid), notTrashed(db, gitlabTaskIssues.taskId)))
  const base = issue && normalize(issue.snapshot)
  if (!issue || !base || updatedAt <= issue.remoteUpdatedAt || Object.keys(changedFields(base, remote)).length === 0) {
    return
  }
  const task = await loadTask(db, link.workspaceId, issue.taskId)
  const directory = await loadDirectory(db, link.workspaceId, task.projectId)
  const { merged, conflicts } = mergeIssue(base, taskSnapshot(task, directory, base), remote)
  const outgoing = Object.keys(changedFields(remote, merged)).length > 0
  await db.transaction(async (tx) => {
    await applyToTask(tx, link.workspaceId, task, merged, conflicts, base)
    await tx
      .update(gitlabTaskIssues)
      .set({ snapshot: remote, remoteUpdatedAt: updatedAt, syncedAt: new Date(), ...(outgoing && { pendingAt: new Date(), nextAttemptAt: new Date() }) })
      .where(and(eq(gitlabTaskIssues.workspaceId, link.workspaceId), eq(gitlabTaskIssues.id, issue.id)))
    if (outgoing) {
      await notifyPush(tx)
    }
  })
}

async function findTaskIssue(db: Db, link: GitlabLink, iid: number) {
  if (link.mode !== 'two_way') {
    return undefined
  }
  const [issue] = await db
    .select({ ...getTableColumns(gitlabTaskIssues), trashed: isNotNull(tasks.deletedAt).mapWith(Boolean) })
    .from(gitlabTaskIssues)
    .innerJoin(tasks, eq(tasks.id, gitlabTaskIssues.taskId))
    .where(and(eq(gitlabTaskIssues.workspaceId, link.workspaceId), eq(gitlabTaskIssues.linkId, link.id), eq(gitlabTaskIssues.issueIid, iid)))
  return issue
}

/**
 * For a webhook, which lacks assignees, labels and milestone titles: reads a linked issue and its notes again from the API.
 * A failure is caught up by the scheduled sync, and the webhook still succeeds.
 */
export async function refreshRemoteIssue(db: Db, client: GitlabClient, link: GitlabLink, iid: number, { fields = true } = {}) {
  const linked = await findTaskIssue(db, link, iid)
  if (!linked) {
    if (fields) {
      await importNewIssue(db, client, link, iid).catch((error: { message?: string }) => console.error(`[gitlab] cannot import ${link.path}#${iid}`, error.message))
    }
    return
  }
  if (linked.trashed) {
    return
  }
  try {
    if (fields) {
      const issue = await client.getIssue(link.gitlabProjectId, iid)
      await applyRemoteIssue(db, link, iid, issueSnapshot(issue), new Date(issue.updated_at))
    }
    await syncComments(db, client, link, linked)
  } catch (error) {
    console.error(`[gitlab] cannot refresh ${link.path}#${iid}`, (error as { message?: string }).message)
  }
}

async function findLink(db: Db, workspaceId: string, projectId: string) {
  const [link] = await db.select().from(gitlabLinks).where(and(eq(gitlabLinks.workspaceId, workspaceId), eq(gitlabLinks.projectId, projectId)))
  return link
}

export async function twoWayLink(db: Db, workspaceId: string, projectId: string) {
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
  const [queued] = issue ? [] : await db.select({ lastError: gitlabIssueQueue.lastError }).from(gitlabIssueQueue).where(and(eq(gitlabIssueQueue.workspaceId, workspaceId), eq(gitlabIssueQueue.taskId, taskId)))
  return {
    twoWay: link?.mode === 'two_way',
    issue: issue ? { iid: issue.iid, url: issue.url, pending: issue.pendingAt !== null, lastError: issue.lastError, syncedAt: issue.syncedAt } : null,
    creating: queued && link?.mode === 'two_way' ? { lastError: queued.lastError } : null
  }
}

type RemoteIssue = Parameters<typeof issueItem>[0]

async function insertLink(tx: Tx, actorId: string | null, link: GitlabLink, task: Pick<LocalTask, 'id' | 'ref'>, issue: RemoteIssue, how: 'created' | 'linked' | 'imported') {
  await tx.insert(gitlabTaskIssues).values({ workspaceId: link.workspaceId, linkId: link.id, taskId: task.id, issueIid: issue.iid, url: issue.web_url, snapshot: issueSnapshot(issue), remoteUpdatedAt: new Date(issue.updated_at) })
  await tx.delete(gitlabSkippedIssues).where(and(eq(gitlabSkippedIssues.workspaceId, link.workspaceId), eq(gitlabSkippedIssues.linkId, link.id), eq(gitlabSkippedIssues.issueIid, issue.iid)))
  await logActivity(tx, { workspaceId: link.workspaceId, actorId, entityType: 'task', entityId: task.id, action: 'gitlab_issue_linked', data: { ref: task.ref, iid: issue.iid, url: issue.web_url, how } })
}

// Unique constraints settle concurrent writes, such as two links of the same issue: the loser rolls back and gets a 409.
async function uniqueTransaction<T>(db: Db, run: (tx: Tx) => Promise<T>, message = 'This task or GitLab issue is already linked') {
  try {
    return await db.transaction(run)
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw createError({ status: 409, message })
    }
    throw error
  }
}

export async function createTaskIssue(db: Db, client: GitlabClient, actorId: string, workspaceId: string, taskId: string) {
  const task = await getTask(db, actorId, workspaceId, taskId)
  await requireProjectRole(db, workspaceId, task.projectId, actorId, 'member')
  const link = await twoWayLink(db, workspaceId, task.projectId)
  await assertFree(db, workspaceId, link, taskId, null)
  await createIssueFor(db, client, link, taskId, actorId)
  return getTaskIssue(db, actorId, workspaceId, taskId)
}

// One lock per link: a webhook for an issue Balise is creating waits for its link, then finds it linked.
async function lockLink(tx: Tx, linkId: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${linkId}))`)
}

/**
 * Everything is checked under the lock before GitLab is called. From the queue, a task linked or created by hand
 * meanwhile left no queue row: nothing is created.
 */
async function createIssueFor(db: Db, client: GitlabClient, link: GitlabLink, taskId: string, actorId: string | null, { queued = false } = {}) {
  const { workspaceId } = link
  let created: Awaited<ReturnType<GitlabClient['createIssue']>> | undefined
  try {
    await uniqueTransaction(db, async (tx) => {
      await lockLink(tx, link.id)
      const [linked] = await tx.select({ id: gitlabTaskIssues.id }).from(gitlabTaskIssues).where(and(eq(gitlabTaskIssues.workspaceId, workspaceId), eq(gitlabTaskIssues.taskId, taskId)))
      if (linked) {
        throw createError({ status: 409, message: 'This task is already linked to a GitLab issue' })
      }
      const removed = await tx.delete(gitlabIssueQueue).where(and(eq(gitlabIssueQueue.workspaceId, workspaceId), eq(gitlabIssueQueue.taskId, taskId))).returning({ id: gitlabIssueQueue.id })
      if (queued && !removed.length) {
        return
      }
      const task = await loadTask(tx, workspaceId, taskId)
      const directory = await loadDirectory(tx, workspaceId, task.projectId)
      created = await client.createIssue(link.gitlabProjectId, taskSnapshot(task, directory, emptySnapshot))
      await insertLink(tx, actorId, link, task, created, 'created')
    })
  } catch (error) {
    // An issue created in GitLab but not linked must not come back as a second task.
    if (created) {
      await db.insert(gitlabSkippedIssues).values({ workspaceId, linkId: link.id, issueIid: created.iid }).onConflictDoNothing()
    }
    throw error
  }
  if (created) {
    await upsertItems(db, link, [issueItem(created)])
  }
}

/** Called in the transaction that creates a task in Balise: its issue is created by the push job. */
export async function queueIssueCreation(tx: Tx, workspaceId: string, projectId: string, taskId: string) {
  const [link] = await tx.select({ id: gitlabLinks.id }).from(gitlabLinks).where(and(eq(gitlabLinks.workspaceId, workspaceId), eq(gitlabLinks.projectId, projectId), eq(gitlabLinks.mode, 'two_way')))
  if (link) {
    await tx.insert(gitlabIssueQueue).values({ workspaceId, linkId: link.id, taskId })
    await notifyPush(tx)
  }
}

/** Called when tasks go to the trash in Balise: their issues stay in GitLab and are not imported again, even once purged. */
export async function skipIssuesOf(tx: Tx, workspaceId: string, taskIds: string[]) {
  if (!taskIds.length) {
    return
  }
  const linked = await tx
    .select({ linkId: gitlabTaskIssues.linkId, issueIid: gitlabTaskIssues.issueIid })
    .from(gitlabTaskIssues)
    .where(and(eq(gitlabTaskIssues.workspaceId, workspaceId), inArray(gitlabTaskIssues.taskId, taskIds)))
  if (linked.length) {
    await tx.insert(gitlabSkippedIssues).values(linked.map(row => ({ workspaceId, ...row }))).onConflictDoNothing()
  }
}

const maxQueueAttempts = 16

// No workspace filter: the push job acts for no user, on every two-way link.
export async function createQueuedIssues(db: Db, client: GitlabClient, limit = 50) {
  const due = await db
    .select({ queued: gitlabIssueQueue, link: gitlabLinks })
    .from(gitlabIssueQueue)
    .innerJoin(gitlabLinks, and(eq(gitlabLinks.id, gitlabIssueQueue.linkId), eq(gitlabLinks.workspaceId, gitlabIssueQueue.workspaceId)))
    .where(and(lte(gitlabIssueQueue.nextAttemptAt, new Date()), eq(gitlabLinks.mode, 'two_way'), notTrashed(db, gitlabIssueQueue.taskId)))
    .orderBy(asc(gitlabIssueQueue.nextAttemptAt))
    .limit(limit)
  let created = 0
  for (const { queued, link } of due) {
    const where = and(eq(gitlabIssueQueue.workspaceId, link.workspaceId), eq(gitlabIssueQueue.id, queued.id))
    try {
      await createIssueFor(db, client, link, queued.taskId, null, { queued: true })
      created++
    } catch (error) {
      const { status, message = 'GitLab issue creation failed' } = error as { status?: number, message?: string }
      // Already linked meanwhile, or failing for half a day: the task gets its Create GitLab issue button back.
      if (status === 409 || queued.attempts + 1 >= maxQueueAttempts) {
        await db.delete(gitlabIssueQueue).where(where)
        continue
      }
      await db.update(gitlabIssueQueue).set({ attempts: queued.attempts + 1, lastError: message, nextAttemptAt: new Date(Date.now() + Math.min(2 ** queued.attempts, 60) * 60_000) }).where(where)
    }
  }
  return created
}

/** Whether a GitLab issue becomes a task on its own, from the import filter of its link. */
export function wantsIssue(link: Pick<GitlabLink, 'mode' | 'importState' | 'importLabels'>, issue: Pick<GitlabIssueSnapshot, 'closed' | 'labels' | 'priority'>) {
  if (link.mode !== 'two_way' || link.importState === 'none' || (link.importState === 'opened' && issue.closed)) {
    return false
  }
  const names = [...issue.labels, ...(issue.priority ? [`priority::${issue.priority}`] : [])].map(name => name.toLowerCase())
  return link.importLabels.every(label => names.includes(label.toLowerCase()))
}

/**
 * Creates the task of an issue under the link lock. Automatic imports skip an issue already linked,
 * or one whose task was unlinked or deleted in Balise.
 */
async function importRemote(db: Db, link: GitlabLink, actorId: string | null, issue: GitlabIssue, auto: boolean) {
  const remote = issueSnapshot(issue)
  const input: CreateTaskInput = {
    projectId: link.projectId,
    parentId: null,
    title: remote.title.slice(0, 300),
    description: remote.description,
    status: remote.closed ? 'done' : 'todo',
    priority: remote.priority ?? 'none',
    assigneeId: null,
    dueDate: remote.dueDate,
    recurrence: null,
    labelIds: [],
    milestoneId: null,
    cycleId: null,
    releaseIds: []
  }
  const taskId = await uniqueTransaction(db, async (tx) => {
    await lockLink(tx, link.id)
    const [linked] = await tx.select({ id: gitlabTaskIssues.id }).from(gitlabTaskIssues).where(and(eq(gitlabTaskIssues.workspaceId, link.workspaceId), eq(gitlabTaskIssues.linkId, link.id), eq(gitlabTaskIssues.issueIid, issue.iid)))
    if (linked && !auto) {
      throw createError({ status: 409, message: 'This GitLab issue is already linked to a task' })
    }
    const [skipped] = auto ? await tx.select({ id: gitlabSkippedIssues.id }).from(gitlabSkippedIssues).where(and(eq(gitlabSkippedIssues.workspaceId, link.workspaceId), eq(gitlabSkippedIssues.linkId, link.id), eq(gitlabSkippedIssues.issueIid, issue.iid))) : []
    if (linked || skipped) {
      return null
    }
    const id = await insertTask(tx, actorId, link.workspaceId, input, { createIssue: false })
    const task = await loadTask(tx, link.workspaceId, id)
    await insertLink(tx, actorId, link, task, issue, 'imported')
    await applyToTask(tx, link.workspaceId, task, remote, [], remote)
    return id
  })
  if (taskId) {
    await upsertItems(db, link, [issueItem(issue)])
  }
  return taskId
}

/** A GitLab issue seen by a webhook or the catch-up job, not linked yet: imported if the link's filter wants it. */
export async function importNewIssue(db: Db, client: GitlabClient, link: GitlabLink, iid: number, known?: GitlabIssueSnapshot) {
  if ((known && !wantsIssue(link, known)) || link.mode !== 'two_way' || link.importState === 'none' || await findTaskIssue(db, link, iid)) {
    return null
  }
  const [skipped] = await db.select({ id: gitlabSkippedIssues.id }).from(gitlabSkippedIssues).where(and(eq(gitlabSkippedIssues.workspaceId, link.workspaceId), eq(gitlabSkippedIssues.linkId, link.id), eq(gitlabSkippedIssues.issueIid, iid)))
  if (skipped) {
    return null
  }
  const issue = await client.getIssue(link.gitlabProjectId, iid)
  return wantsIssue(link, issueSnapshot(issue)) ? importRemote(db, link, null, issue, true) : null
}

const maxImport = 5000

/** Imports every issue the filter wants, for links where two-way or the filter was just turned on. */
export async function importPendingLinks(db: Db, client: GitlabClient) {
  const links = await db.select().from(gitlabLinks).where(and(isNotNull(gitlabLinks.importPendingAt), eq(gitlabLinks.mode, 'two_way')))
  let imported = 0
  for (const link of links) {
    const startedAt = new Date()
    try {
      if (link.importState !== 'none') {
        const issues = await client.listIssues(link.gitlabProjectId, { state: link.importState, labels: link.importLabels }, maxImport)
        let count = 0
        let failed = 0
        for (const issue of issues) {
          try {
            if (wantsIssue(link, issueSnapshot(issue)) && await importRemote(db, link, null, issue, true)) {
              count++
            }
          } catch (error) {
            failed++
            console.error(`[gitlab] cannot import ${link.path}#${issue.iid}`, (error as { message?: string }).message)
          }
        }
        imported += count
        // Issues missed here, failed or past the bound, still come one by one with their next change.
        await db.transaction(async (tx) => {
          await logActivity(tx, { workspaceId: link.workspaceId, actorId: null, entityType: 'gitlab', entityId: link.projectId, action: 'imported', data: { path: link.path, count, failed, truncated: issues.length >= maxImport } })
        })
      }
      await db
        .update(gitlabLinks)
        .set({ importPendingAt: null })
        .where(and(eq(gitlabLinks.workspaceId, link.workspaceId), eq(gitlabLinks.id, link.id), lte(gitlabLinks.importPendingAt, startedAt)))
    } catch (error) {
      console.error(`[gitlab] cannot import the issues of ${link.path}`, (error as { message?: string }).message)
    }
  }
  return imported
}

export async function setImportFilter(db: Db, actorId: string, workspaceId: string, projectId: string, filter: Partial<GitlabImportFilter>) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'admin')
  const link = await findLink(db, workspaceId, projectId)
  if (!link) {
    throw createError({ status: 404, message: 'Project is not linked to GitLab' })
  }
  const next = { importState: filter.importState ?? link.importState, importLabels: filter.importLabels ?? link.importLabels }
  await db.transaction(async (tx) => {
    await tx
      .update(gitlabLinks)
      .set({ ...next, importPendingAt: link.mode === 'two_way' && next.importState !== 'none' ? new Date() : null })
      .where(and(eq(gitlabLinks.workspaceId, workspaceId), eq(gitlabLinks.id, link.id)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'gitlab', entityId: projectId, action: 'mode_changed', data: { path: link.path, ...next } })
    await notifyPush(tx)
  })
  return getLink(db, actorId, workspaceId, projectId)
}

/** Links an existing issue: the task takes the issue's fields. */
export async function linkTaskIssue(db: Db, client: GitlabClient, actorId: string, workspaceId: string, taskId: string, iid: number) {
  const task = await getTask(db, actorId, workspaceId, taskId)
  await requireProjectRole(db, workspaceId, task.projectId, actorId, 'member')
  const link = await twoWayLink(db, workspaceId, task.projectId)
  await assertFree(db, workspaceId, link, taskId, null)
  await assertFree(db, workspaceId, link, null, iid)
  const issue = await client.getIssue(link.gitlabProjectId, iid)
  await uniqueTransaction(db, async (tx) => {
    await lockLink(tx, link.id)
    await insertLink(tx, actorId, link, task, issue, 'linked')
    await applyToTask(tx, workspaceId, task, issueSnapshot(issue), [], issueSnapshot(issue))
  })
  await upsertItems(db, link, [issueItem(issue)])
  return getTaskIssue(db, actorId, workspaceId, taskId)
}

/** The issue stays as it is in GitLab. */
export async function unlinkTaskIssue(db: Db, actorId: string, workspaceId: string, taskId: string) {
  const task = await getTask(db, actorId, workspaceId, taskId)
  await requireProjectRole(db, workspaceId, task.projectId, actorId, 'member')
  await db.transaction(async (tx) => {
    const [row] = await tx.delete(gitlabTaskIssues).where(and(eq(gitlabTaskIssues.workspaceId, workspaceId), eq(gitlabTaskIssues.taskId, taskId))).returning()
    if (!row) {
      throw createError({ status: 404, message: 'Task is not linked to a GitLab issue' })
    }
    await tx.insert(gitlabSkippedIssues).values({ workspaceId, linkId: row.linkId, issueIid: row.issueIid }).onConflictDoNothing()
    await logActivity(tx, { workspaceId, actorId, entityType: 'task', entityId: taskId, action: 'gitlab_issue_unlinked', data: { ref: task.ref, iid: row.issueIid } })
  })
}

export async function importIssue(db: Db, client: GitlabClient, actorId: string, workspaceId: string, projectId: string, iid: number) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'member')
  const link = await twoWayLink(db, workspaceId, projectId)
  await assertFree(db, workspaceId, link, null, iid)
  const issue = await client.getIssue(link.gitlabProjectId, iid)
  const taskId = await importRemote(db, link, actorId, issue, false)
  return getTask(db, actorId, workspaceId, taskId!)
}

export async function setSyncMode(db: Db, client: GitlabClient, actorId: string, workspaceId: string, projectId: string, mode: GitlabSyncMode) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'admin')
  const link = await findLink(db, workspaceId, projectId)
  if (!link) {
    throw createError({ status: 404, message: 'Project is not linked to GitLab' })
  }
  if (mode === 'two_way') {
    if (!(await client.tokenScopes()).includes('api')) {
      throw createError({ status: 400, message: 'The GitLab token needs the api scope to write to GitLab' })
    }
  }
  // The partial unique index allows one two-way link per GitLab project, across workspaces.
  await uniqueTransaction(db, async (tx) => {
    const importPendingAt = mode === 'two_way' && link.importState !== 'none' ? new Date() : null
    await tx.update(gitlabLinks).set({ mode, importPendingAt }).where(and(eq(gitlabLinks.workspaceId, workspaceId), eq(gitlabLinks.id, link.id)))
    // Back to two-way: reconcile every linked task, since nothing was pushed in between.
    await tx
      .update(gitlabTaskIssues)
      .set(mode === 'two_way' ? { pendingAt: new Date(), nextAttemptAt: new Date() } : { pendingAt: null, nextAttemptAt: null })
      .where(and(eq(gitlabTaskIssues.workspaceId, workspaceId), eq(gitlabTaskIssues.linkId, link.id)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'gitlab', entityId: projectId, action: 'mode_changed', data: { path: link.path, mode } })
    if (mode === 'two_way') {
      await notifyPush(tx)
    }
  }, 'This GitLab project is already synced two-way elsewhere')
  return getLink(db, actorId, workspaceId, projectId)
}
