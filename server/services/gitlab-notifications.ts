import { and, eq, inArray, isNotNull, or } from 'drizzle-orm'
import type { Db } from '../db'
import { gitlabItems, members, notifications, users } from '../db/schema'
import { notifyUser } from './notifications'
import type { GitlabLink } from './gitlab'

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

/** Members of the workspace behind GitLab user ids, through the GitLab account linked to their profile. */
async function membersOf(tx: Tx, workspaceId: string, gitlabUserIds: number[]) {
  if (!gitlabUserIds.length) {
    return []
  }
  const rows = await tx
    .select({ id: users.id })
    .from(users)
    .innerJoin(members, and(eq(members.userId, users.id), eq(members.workspaceId, workspaceId)))
    .where(and(isNotNull(users.gitlabUserId), inArray(users.gitlabUserId, gitlabUserIds)))
  return rows.map(row => row.id)
}

async function notify(tx: Tx, workspaceId: string, userId: string, gitlabItemId: string, kind: 'review_requested' | 'pipeline_failed', key: string) {
  const created = await tx
    .insert(notifications)
    .values({ workspaceId, userId, gitlabItemId, kind, key })
    .onConflictDoNothing()
    .returning({ id: notifications.id })
  if (created.length) {
    await notifyUser(tx, workspaceId, userId)
  }
}

export async function notifyReviewers(tx: Tx, workspaceId: string, mergeRequestId: string, gitlabUserIds: number[]) {
  for (const userId of await membersOf(tx, workspaceId, gitlabUserIds)) {
    await notify(tx, workspaceId, userId, mergeRequestId, 'review_requested', `review:${mergeRequestId}:${userId}`)
  }
}

/** A failed pipeline on the branch of an open merge request tells its author. */
export async function notifyFailedPipeline(tx: Tx, link: GitlabLink, pipelineId: string, ref: string | null) {
  if (!ref) {
    return
  }
  const iid = /^refs\/merge-requests\/(\d+)\/head$/.exec(ref)?.[1]
  const mergeRequests = await tx
    .select({ id: gitlabItems.id, authorId: gitlabItems.authorId })
    .from(gitlabItems)
    .where(and(
      eq(gitlabItems.workspaceId, link.workspaceId),
      eq(gitlabItems.linkId, link.id),
      eq(gitlabItems.kind, 'merge_request'),
      eq(gitlabItems.state, 'opened'),
      iid ? or(eq(gitlabItems.externalId, iid), eq(gitlabItems.ref, ref)) : eq(gitlabItems.ref, ref)
    ))
  for (const mergeRequest of mergeRequests) {
    for (const userId of await membersOf(tx, link.workspaceId, mergeRequest.authorId ? [mergeRequest.authorId] : [])) {
      await notify(tx, link.workspaceId, userId, mergeRequest.id, 'pipeline_failed', `pipeline:${pipelineId}:${userId}`)
    }
  }
}
