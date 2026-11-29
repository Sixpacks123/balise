import { and, count, eq, lt, max, notInArray, sql } from 'drizzle-orm'
import { finishedStatuses } from '#shared/schemas/tasks'
import type { Db } from '../db'
import { projects, tasks } from '../db/schema'
import { requireReader } from './access'
import { listMilestones, listReleases, type Health } from './planning'

const healthOrder: Health[] = ['on_track', 'needs_attention', 'at_risk']

export type NextDue = { kind: 'milestone' | 'release', name: string, date: string }

/**
 * Indicators of each visible project, one query per indicator: progress (canceled tasks left out),
 * overdue tasks, worst health and nearest date of the open milestones and releases, last task change.
 */
export async function listProjectSummaries(db: Db, actorId: string, workspaceId: string, now = new Date()) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  const today = now.toISOString().slice(0, 10)
  const scope = and(eq(tasks.workspaceId, workspaceId), visible(tasks.projectId))

  const [visibleProjects, progress, overdue, milestones, releases] = await Promise.all([
    db.select({ id: projects.id, createdAt: projects.createdAt }).from(projects).where(and(eq(projects.workspaceId, workspaceId), visible(projects.id))),
    db
      .select({
        projectId: tasks.projectId,
        total: sql<number>`count(*) filter (where ${tasks.status} <> 'canceled')`.mapWith(Number),
        done: sql<number>`count(*) filter (where ${tasks.status} = 'done')`.mapWith(Number),
        updatedAt: max(tasks.updatedAt)
      })
      .from(tasks)
      .where(scope)
      .groupBy(tasks.projectId),
    db
      .select({ projectId: tasks.projectId, n: count() })
      .from(tasks)
      .where(and(scope, notInArray(tasks.status, finishedStatuses), lt(tasks.dueDate, today)))
      .groupBy(tasks.projectId),
    listMilestones(db, actorId, workspaceId),
    listReleases(db, actorId, workspaceId)
  ])

  const open = [
    ...milestones.filter(item => !item.closedAt).map(item => ({ ...item, kind: 'milestone' as const })),
    ...releases.filter(item => !item.releasedAt).map(item => ({ ...item, kind: 'release' as const }))
  ]
  const progressOf = new Map(progress.map(row => [row.projectId, row]))
  const overdueOf = new Map(overdue.map(row => [row.projectId, row.n]))

  return visibleProjects.map((project) => {
    const items = open.filter(item => item.projectId === project.id)
    const health = items.reduce<Health | null>((worst, item) => item.health && (!worst || healthOrder.indexOf(item.health) > healthOrder.indexOf(worst)) ? item.health : worst, null)
    const next = items
      .filter((item): item is typeof item & { targetDate: string } => item.targetDate !== null)
      .sort((a, b) => a.targetDate.localeCompare(b.targetDate))[0]
    const row = progressOf.get(project.id)
    return {
      projectId: project.id,
      progress: { total: row?.total ?? 0, done: row?.done ?? 0 },
      overdue: overdueOf.get(project.id) ?? 0,
      health,
      nextDue: next ? { kind: next.kind, name: next.name, date: next.targetDate } satisfies NextDue : null,
      lastActivityAt: row?.updatedAt && row.updatedAt > project.createdAt ? row.updatedAt : project.createdAt
    }
  })
}
