import { and, asc, eq, gt, inArray, isNull, lt, lte } from 'drizzle-orm'
import type { WebhookEvent } from '#shared/schemas/webhooks'
import type { Db } from '../db'
import { activityLog, members, projects, users, webhookDeliveries, webhooks } from '../db/schema'
import { webhookSubjects } from './operations'

/** Activity younger than this is left for the next run, so that a transaction still committing is not skipped. */
const SETTLE_MS = 30_000

type Entry = typeof activityLog.$inferSelect
type Subjects = Awaited<ReturnType<typeof webhookSubjects>>
type Subject = { projectId: string | null, body: Record<string, unknown> }

function eventsOf(entry: Pick<Entry, 'entityType' | 'action' | 'data'>): WebhookEvent[] {
  const key = `${entry.entityType}.${entry.action}`
  switch (key) {
    case 'task.created': return ['task.created']
    case 'task.updated': return entry.data.status === 'done' ? ['task.updated', 'task.done'] : ['task.updated']
    case 'task.deleted': return ['task.deleted']
    case 'comment.created': return ['comment.created']
    case 'release.released': return ['release.released']
    default: return []
  }
}

/** The view of an active owner, or else an admin: webhooks are managed by admins, who see every project. */
async function ownerSubjects(db: Db, workspaceId: string) {
  const [admin] = await db
    .select({ userId: members.userId, role: members.role })
    .from(members)
    .innerJoin(users, eq(users.id, members.userId))
    .where(and(eq(members.workspaceId, workspaceId), inArray(members.role, ['owner', 'admin']), isNull(users.disabledAt)))
    .orderBy(asc(members.role))
    .limit(1)
  return admin ? webhookSubjects(db, { userId: admin.userId, workspaceId, role: admin.role, scopes: ['read'], agent: null }) : null
}

async function describeEntries(subjects: Subjects, entries: Entry[]) {
  const taskIdOf = (entry: Entry) => entry.entityType === 'comment' ? String(entry.data.taskId) : entry.entityId
  const tasks = await subjects.tasks([...new Set(entries.filter(e => e.entityType !== 'release' && e.action !== 'deleted').map(taskIdOf))])
  const described = new Map<string, Subject>()
  for (const entry of entries) {
    const head = { at: entry.createdAt.toISOString(), actor: subjects.actor(entry.actorId) }
    if (entry.entityType === 'release') {
      const release = subjects.release(entry.entityId)
      if (release) {
        described.set(entry.id, { projectId: release.projectId, body: { ...head, project: release.project, release: release.release } })
      }
    } else if (entry.action === 'deleted') {
      const projectId = typeof entry.data.projectId === 'string' ? entry.data.projectId : null
      described.set(entry.id, { projectId, body: { ...head, task: { ref: entry.data.ref, title: entry.data.title } } })
    } else {
      const task = tasks.get(taskIdOf(entry))
      const comment = task && entry.entityType === 'comment' ? await subjects.comment(taskIdOf(entry), entry.entityId) : undefined
      if (task && (entry.entityType !== 'comment' || comment)) {
        const changes = entry.action === 'updated' ? { changes: entry.data.fields } : {}
        described.set(entry.id, { projectId: task.projectId, body: { ...head, task: task.task, ...changes, ...(comment && { comment }) } })
      }
    }
  }
  return described
}

/** Turns the new activity of each enabled webhook into deliveries. */
export async function queueWebhookDeliveries(db: Db, now = new Date()) {
  const until = new Date(now.getTime() - SETTLE_MS)
  const due = await db.select().from(webhooks).where(and(eq(webhooks.enabled, true), lt(webhooks.cursorAt, until)))
  let queued = 0
  for (const workspaceId of new Set(due.map(w => w.workspaceId))) {
    const hooks = due.filter(w => w.workspaceId === workspaceId)
    const from = new Date(Math.min(...hooks.map(w => w.cursorAt.getTime())))
    const entries = await db
      .select()
      .from(activityLog)
      .where(and(eq(activityLog.workspaceId, workspaceId), gt(activityLog.createdAt, from), lte(activityLog.createdAt, until), inArray(activityLog.entityType, ['task', 'comment', 'release'])))
      .orderBy(asc(activityLog.createdAt))
    const relevant = entries.filter(entry => eventsOf(entry).length)
    const subjects = relevant.length ? await ownerSubjects(db, workspaceId) : null
    const described = subjects ? await describeEntries(subjects, relevant) : new Map<string, Subject>()
    // The sample data of the example project is not sent to integrations.
    const examples = described.size ? await db.select({ id: projects.id }).from(projects).where(and(eq(projects.workspaceId, workspaceId), eq(projects.isExample, true))) : []
    const exampleIds = new Set(examples.map(example => example.id))
    for (const [id, subject] of described) {
      if (subject.projectId && exampleIds.has(subject.projectId)) {
        described.delete(id)
      }
    }
    for (const webhook of hooks) {
      const rows = relevant
        .filter(entry => entry.createdAt > webhook.cursorAt)
        .flatMap(entry => eventsOf(entry).map(event => ({ entry, event, subject: described.get(entry.id) })))
        .filter(({ event, subject }) => subject && webhook.events.includes(event)
          && (!webhook.projectIds.length || (subject.projectId !== null && webhook.projectIds.includes(subject.projectId))))
        .map(({ entry, event, subject }) => ({
          workspaceId,
          webhookId: webhook.id,
          event,
          activityId: entry.id,
          payload: { event, ...subject!.body },
          nextAttemptAt: now,
          createdAt: entry.createdAt
        }))
      await db.transaction(async (tx) => {
        if (rows.length) {
          const inserted = await tx.insert(webhookDeliveries).values(rows).onConflictDoNothing().returning({ id: webhookDeliveries.id })
          queued += inserted.length
        }
        await tx.update(webhooks).set({ cursorAt: until }).where(eq(webhooks.id, webhook.id))
      })
    }
  }
  return queued
}
