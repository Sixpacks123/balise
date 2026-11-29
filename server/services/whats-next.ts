import { and, asc, desc, eq, gte, isNotNull, isNull, lte, ne, notInArray, notLike, or } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { todayIn } from '#shared/quick-task'
import type { WhatsNextQuery } from '#shared/schemas/whats-next'
import type { Db } from '../db'
import { gitlabItems, gitlabLinks, members, projects, taskDependencies, tasks, todos, users, workspaces } from '../db/schema'
import { requireReader } from './access'
import { listMyMergeRequests } from './gitlab'

const finished: ('done' | 'canceled')[] = ['done', 'canceled']
const priorities = ['urgent', 'high', 'medium', 'low', 'none']
/** GitLab detailed merge statuses that wait on the author: open threads, changes asked, conflicts */
const needsAuthor = ['discussions_not_resolved', 'requested_changes', 'conflict', 'need_rebase']
/** A failed pipeline on a branch without merge request is shown for this long */
const branchPipelineDays = 7

const blocked = alias(tasks, 'blocked')
const blockedProjects = alias(projects, 'blocked_projects')
const blockedAssignees = alias(users, 'blocked_assignees')

const byDueDate = (a: { dueDate: string | null }, b: { dueDate: string | null }) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999')
const byPriority = (a: { priority: string }, b: { priority: string }) => priorities.indexOf(a.priority) - priorities.indexOf(b.priority)
const reasons = ['overdue', 'today', 'in_progress']

/** Most urgent first in each section, for one workspace or all of them. */
const urgency = {
  blocking: (a: { priority: string, dueDate: string | null }, b: { priority: string, dueDate: string | null }) => byPriority(a, b) || byDueDate(a, b),
  pipelines: (a: { updatedAt: Date }, b: { updatedAt: Date }) => b.updatedAt.getTime() - a.updatedAt.getTime(),
  toReview: (a: { openedAt: Date }, b: { openedAt: Date }) => a.openedAt.getTime() - b.openedAt.getTime(),
  mergeRequests: (a: { updatedAt: Date }, b: { updatedAt: Date }) => a.updatedAt.getTime() - b.updatedAt.getTime(),
  tasks: (a: { reason: string, priority: string, dueDate: string | null }, b: { reason: string, priority: string, dueDate: string | null }) => reasons.indexOf(a.reason) - reasons.indexOf(b.reason) || byDueDate(a, b) || byPriority(a, b),
  todos: byDueDate
}

/**
 * What waits on the user in a workspace, by section: their tasks that block a colleague, failed pipelines of their
 * merge requests and branches, merge requests to review, their merge requests that need work, their urgent and
 * ongoing tasks, then their to-dos due today.
 */
export async function getWhatsNext(db: Db, actorId: string, workspaceId: string, { timeZone }: WhatsNextQuery, now = new Date()) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  const today = todayIn(timeZone, now)
  const mine = and(eq(tasks.workspaceId, workspaceId), eq(tasks.assigneeId, actorId), notInArray(tasks.status, finished), visible(tasks.projectId), isNull(projects.archivedAt))

  const blockingRows = await db
    .select({
      id: tasks.id,
      key: projects.key,
      number: tasks.number,
      title: tasks.title,
      status: tasks.status,
      priority: tasks.priority,
      dueDate: tasks.dueDate,
      blockedKey: blockedProjects.key,
      blockedNumber: blocked.number,
      blockedTitle: blocked.title,
      blockedAssignee: blockedAssignees.name
    })
    .from(taskDependencies)
    .innerJoin(tasks, eq(tasks.id, taskDependencies.blockerId))
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .innerJoin(blocked, and(eq(blocked.id, taskDependencies.blockedId), eq(blocked.workspaceId, workspaceId)))
    .innerJoin(blockedProjects, eq(blockedProjects.id, blocked.projectId))
    .innerJoin(blockedAssignees, eq(blockedAssignees.id, blocked.assigneeId))
    .where(and(
      eq(taskDependencies.workspaceId, workspaceId),
      mine,
      notInArray(blocked.status, finished),
      ne(blocked.assigneeId, actorId),
      visible(blocked.projectId),
      isNull(blockedProjects.archivedAt)
    ))
    .orderBy(asc(blockedProjects.key), asc(blocked.number))
  const blocking = [...new Set(blockingRows.map(row => row.id))].map((id) => {
    const rows = blockingRows.filter(row => row.id === id)
    const { key, number, title, status, priority, dueDate } = rows[0]!
    return {
      id,
      ref: `${key}-${number}`,
      title,
      status,
      priority,
      dueDate,
      blocks: rows.map(row => ({ ref: `${row.blockedKey}-${row.blockedNumber}`, title: row.blockedTitle, assignee: row.blockedAssignee }))
    }
  })

  const taskRows = await db
    .select({ id: tasks.id, key: projects.key, number: tasks.number, title: tasks.title, status: tasks.status, priority: tasks.priority, dueDate: tasks.dueDate })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(and(mine, or(lte(tasks.dueDate, today), eq(tasks.status, 'in_progress'))))
    .limit(200)
  const urgentTasks = taskRows
    .filter(task => !blocking.some(other => other.id === task.id))
    .map(({ key, number, ...task }) => ({
      ...task,
      ref: `${key}-${number}`,
      reason: task.dueDate && task.dueDate < today ? 'overdue' as const : task.dueDate === today ? 'today' as const : 'in_progress' as const
    }))

  const todayTodos = await db
    .select({ id: todos.id, title: todos.title, dueDate: todos.dueDate })
    .from(todos)
    .where(and(eq(todos.workspaceId, workspaceId), eq(todos.userId, actorId), isNull(todos.doneAt), lte(todos.dueDate, today)))
    .limit(100)

  const { linked, mergeRequests } = await listMyMergeRequests(db, actorId, workspaceId)
  const own = mergeRequests.filter(m => m.authored || m.assigned)
  const mergeRequestOf = (m: typeof mergeRequests[number]) => ({ id: m.id, projectKey: m.projectKey, iid: Number(m.externalId), title: m.title, url: m.url, task: m.task?.ref ?? null })
  const pipelines: { id: string, projectKey: string, title: string, branch: string | null, url: string, mergeRequest: { iid: number, url: string } | null, task: string | null, updatedAt: Date }[] = own
    .filter(m => m.pipeline?.status === 'failed')
    .map(m => ({ id: m.id, projectKey: m.projectKey, title: m.title, branch: m.ref, url: m.pipeline!.url, mergeRequest: { iid: Number(m.externalId), url: m.url }, task: m.task?.ref ?? null, updatedAt: m.updatedAt }))

  const [user] = await db.select({ gitlabUsername: users.gitlabUsername }).from(users).where(eq(users.id, actorId))
  if (linked && user?.gitlabUsername) {
    const since = new Date(now.getTime() - branchPipelineDays * 86400000)
    const latest = db.$with('latest').as(db
      .selectDistinctOn([gitlabItems.linkId, gitlabItems.ref], { id: gitlabItems.id, projectKey: projects.key, title: gitlabItems.title, state: gitlabItems.state, url: gitlabItems.url, ref: gitlabItems.ref, author: gitlabItems.author, updatedAt: gitlabItems.updatedAt })
      .from(gitlabItems)
      .innerJoin(gitlabLinks, and(eq(gitlabLinks.id, gitlabItems.linkId), eq(gitlabLinks.workspaceId, workspaceId)))
      .innerJoin(projects, and(eq(projects.id, gitlabLinks.projectId), eq(projects.workspaceId, workspaceId)))
      .where(and(eq(gitlabItems.workspaceId, workspaceId), visible(gitlabLinks.projectId), eq(gitlabItems.kind, 'pipeline'), isNotNull(gitlabItems.ref), gte(gitlabItems.updatedAt, since)))
      .orderBy(gitlabItems.linkId, gitlabItems.ref, desc(gitlabItems.updatedAt)))
    const failed = await db
      .with(latest)
      .select()
      .from(latest)
      .where(and(eq(latest.state, 'failed'), eq(latest.author, user.gitlabUsername), notLike(latest.ref, 'refs/merge-requests/%')))
      .orderBy(desc(latest.updatedAt))
      .limit(100)
    const covered = new Set(own.map(m => m.ref))
    for (const pipeline of failed) {
      if (!covered.has(pipeline.ref)) {
        pipelines.push({ id: pipeline.id, projectKey: pipeline.projectKey, title: pipeline.title, branch: pipeline.ref, url: pipeline.url, mergeRequest: null, task: null, updatedAt: pipeline.updatedAt })
      }
    }
  }

  return {
    gitlabLinked: linked,
    blocking: blocking.sort(urgency.blocking),
    pipelines: pipelines.sort(urgency.pipelines),
    toReview: mergeRequests
      .filter(m => m.reviewing && !m.draft)
      .map(m => ({ ...mergeRequestOf(m), author: m.author, openedAt: m.openedAt ?? m.updatedAt }))
      .sort(urgency.toReview),
    mergeRequests: own
      .filter(m => m.mergeStatus && needsAuthor.includes(m.mergeStatus))
      .map(m => ({ ...mergeRequestOf(m), mergeStatus: m.mergeStatus!, updatedAt: m.updatedAt }))
      .sort(urgency.mergeRequests),
    tasks: urgentTasks.sort(urgency.tasks),
    todos: todayTodos.sort(urgency.todos)
  }
}

type WhatsNext = Awaited<ReturnType<typeof getWhatsNext>>

/** What waits on the user across all their workspaces, each item tagged with its workspace. */
export async function getMyWhatsNext(db: Db, userId: string, query: WhatsNextQuery, now = new Date()) {
  const mine = await db
    .select({ workspaceId: workspaces.id, workspaceName: workspaces.name })
    .from(members)
    .innerJoin(workspaces, eq(workspaces.id, members.workspaceId))
    .where(eq(members.userId, userId))
    .orderBy(asc(workspaces.name))
  const lists = await Promise.all(mine.map(async workspace => ({ workspace, next: await getWhatsNext(db, userId, workspace.workspaceId, query, now) })))
  const all = <T>(pick: (next: WhatsNext) => T[], compare: (a: T, b: T) => number) =>
    lists.flatMap(({ workspace, next }) => pick(next).map(item => ({ ...item, ...workspace }))).sort(compare)
  return {
    gitlabLinked: lists.some(({ next }) => next.gitlabLinked),
    blocking: all(next => next.blocking, urgency.blocking),
    pipelines: all(next => next.pipelines, urgency.pipelines),
    toReview: all(next => next.toReview, urgency.toReview),
    mergeRequests: all(next => next.mergeRequests, urgency.mergeRequests),
    tasks: all(next => next.tasks, urgency.tasks),
    todos: all(next => next.todos, urgency.todos)
  }
}
