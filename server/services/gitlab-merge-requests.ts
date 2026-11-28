import { and, eq } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { TaskStatus } from '#shared/schemas/tasks'
import type { Db } from '../db'
import { gitlabItems, gitlabLinks, gitlabTaskIssues, projects, tasks } from '../db/schema'
import { requireProjectRole } from './access'
import { logActivity } from './activity'
import { getLink, mergeRequestItem, upsertItems, type GitlabClient, type GitlabItemInput, type GitlabLink } from './gitlab'
import { queueTaskPush, twoWayLink } from './gitlab-issues'
import { statusOf } from './statuses'
import { getTask, scheduleNextOccurrenceOf } from './tasks'

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

export function branchName(ref: string, title: string) {
  const slug = title.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/^-|-$/g, '')
  return slug ? `${ref.toLowerCase()}-${slug}` : ref.toLowerCase()
}

/** Opens a branch from the default branch and a draft merge request that closes the linked issue, if any. */
export async function createTaskMergeRequest(db: Db, client: GitlabClient, actorId: string, workspaceId: string, taskId: string) {
  const task = await getTask(db, actorId, workspaceId, taskId)
  await requireProjectRole(db, workspaceId, task.projectId, actorId, 'member')
  const link = await twoWayLink(db, workspaceId, task.projectId)
  const [open] = await db
    .select({ url: gitlabItems.url })
    .from(gitlabItems)
    .where(and(eq(gitlabItems.workspaceId, workspaceId), eq(gitlabItems.linkId, link.id), eq(gitlabItems.taskId, taskId), eq(gitlabItems.kind, 'merge_request'), eq(gitlabItems.state, 'opened')))
  if (open) {
    throw createError({ status: 409, message: 'This task already has an open merge request' })
  }
  const project = await client.getProject(String(link.gitlabProjectId))
  if (!project.default_branch) {
    throw createError({ status: 400, message: 'The GitLab project has no default branch' })
  }
  const [issue] = await db
    .select({ iid: gitlabTaskIssues.issueIid })
    .from(gitlabTaskIssues)
    .where(and(eq(gitlabTaskIssues.workspaceId, workspaceId), eq(gitlabTaskIssues.linkId, link.id), eq(gitlabTaskIssues.taskId, taskId)))
  const branch = branchName(task.ref, task.title)
  // A branch left by an earlier attempt, or by a merge request closed since, is reused: Balise never deletes it.
  await client.createBranch(link.gitlabProjectId, branch, project.default_branch).catch((error: { status?: number }) => {
    if (error.status !== 409) throw error
  })
  const mergeRequest = await client.createMergeRequest(link.gitlabProjectId, {
    source_branch: branch,
    target_branch: project.default_branch,
    title: `Draft: ${task.ref} ${task.title}`,
    description: issue ? `Closes #${issue.iid}` : task.ref
  })
  await upsertItems(db, link, [mergeRequestItem(mergeRequest)])
  return { iid: mergeRequest.iid, url: mergeRequest.web_url, branch }
}

export async function setFollowMergeRequests(db: Db, actorId: string, workspaceId: string, projectId: string, follow: boolean) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'admin')
  await db.transaction(async (tx) => {
    const [link] = await tx
      .update(gitlabLinks)
      .set({ followMergeRequests: follow })
      .where(and(eq(gitlabLinks.workspaceId, workspaceId), eq(gitlabLinks.projectId, projectId)))
      .returning({ path: gitlabLinks.path })
    if (!link) {
      throw createError({ status: 404, message: 'Project is not linked to GitLab' })
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'gitlab', entityId: projectId, action: 'mode_changed', data: { path: link.path, followMergeRequests: follow } })
  })
  return getLink(db, actorId, workspaceId, projectId)
}

const progress: TaskStatus[] = ['backlog', 'todo', 'in_progress', 'in_review', 'done']

export function statusOfMergeRequest(state: string, draft: boolean): TaskStatus | null {
  if (state === 'merged') {
    return 'done'
  }
  return state === 'opened' ? (draft ? 'in_progress' : 'in_review') : null
}

/** A task of the linked project moves forward with its merge request, never back, and a canceled task stays canceled. */
export async function followMergeRequest(tx: Tx, link: GitlabLink, taskId: string, item: GitlabItemInput) {
  const wanted = statusOfMergeRequest(item.state, item.draft ?? false)
  if (!wanted) {
    return
  }
  const { workspaceId } = link
  const { status: target, statusId, statusName } = await statusOf(tx, workspaceId, link.projectId, wanted)
  const [task] = await tx
    .select({ status: tasks.status, title: tasks.title, key: projects.key, number: tasks.number })
    .from(tasks)
    .innerJoin(projects, and(eq(projects.id, tasks.projectId), eq(projects.workspaceId, workspaceId)))
    .where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.id, taskId), eq(tasks.projectId, link.projectId)))
    .for('update', { of: tasks })
  if (!task || task.status === 'canceled' || progress.indexOf(task.status) >= progress.indexOf(target)) {
    return
  }
  await tx.update(tasks).set({ status: target, statusId, updatedAt: new Date() }).where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.id, taskId)))
  await logActivity(tx, { workspaceId, actorId: null, entityType: 'task', entityId: taskId, action: 'updated', data: { ref: `${task.key}-${task.number}`, title: task.title, fields: ['status'], status: target, statusName, source: 'gitlab', mergeRequest: Number(item.externalId) } })
  await queueTaskPush(tx, workspaceId, taskId)
  if (target === 'done') {
    await scheduleNextOccurrenceOf(tx, null, workspaceId, taskId)
  }
}
