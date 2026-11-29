import { and, asc, eq, gte, isNotNull, isNull, notInArray, sql } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import { closedTaskStatuses } from '#shared/schemas/tasks'
import { absenceOn, type CreateAbsenceInput } from '#shared/schemas/workload'
import type { Db } from '../db'
import { absences, agents, members, projects, tasks, users } from '../db/schema'
import { isoDate } from '../utils/dates'
import { getMemberRole, hasRole, requireRole, requireReader, type Role } from './access'
import { logActivity } from './activity'

function requireNotGuest(role: Role) {
  if (role === 'guest') {
    throw createError({ status: 403, message: 'Guests cannot see the workload of the workspace' })
  }
}

/** Current and upcoming absences. The note stays between the member and the admins. */
async function currentAbsences(db: Db, actorId: string, role: Role, workspaceId: string, today: string) {
  const rows = await db
    .select({ id: absences.id, userId: absences.userId, startDate: absences.startDate, endDate: absences.endDate, note: absences.note })
    .from(absences)
    .where(and(eq(absences.workspaceId, workspaceId), gte(absences.endDate, today)))
    .orderBy(asc(absences.startDate))
  return rows.map(row => ({ ...row, note: hasRole(role, 'admin') || row.userId === actorId ? row.note : null }))
}

export async function listAbsences(db: Db, actorId: string, workspaceId: string, today = isoDate(new Date())) {
  const role = await requireRole(db, workspaceId, actorId, 'viewer')
  requireNotGuest(role)
  return currentAbsences(db, actorId, role, workspaceId, today)
}

/** Members declare their own absences; admins also those of the others. Agents take none. */
export async function createAbsence(db: Db, actorId: string, workspaceId: string, input: CreateAbsenceInput) {
  const userId = input.userId ?? actorId
  await requireRole(db, workspaceId, actorId, userId === actorId ? 'member' : 'admin')
  if (!await getMemberRole(db, workspaceId, userId)) {
    throw createError({ status: 400, message: 'Unknown member' })
  }
  const [agent] = await db.select({ userId: agents.userId }).from(agents).where(eq(agents.userId, userId))
  if (agent) {
    throw createError({ status: 400, message: 'Agents take no absence' })
  }
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(absences)
      .values({ workspaceId, userId, startDate: input.startDate, endDate: input.endDate, note: input.note, createdById: actorId })
      .returning({ id: absences.id, userId: absences.userId, startDate: absences.startDate, endDate: absences.endDate, note: absences.note })
    const [user] = await tx.select({ name: users.name }).from(users).where(eq(users.id, userId))
    await logActivity(tx, { workspaceId, actorId, entityType: 'absence', entityId: row!.id, action: 'created', data: { name: user!.name, startDate: row!.startDate, endDate: row!.endDate } })
    return row!
  })
}

export async function deleteAbsence(db: Db, actorId: string, workspaceId: string, absenceId: string) {
  const role = await requireRole(db, workspaceId, actorId, 'member')
  const [absence] = await db.select({ userId: absences.userId }).from(absences).where(and(eq(absences.workspaceId, workspaceId), eq(absences.id, absenceId)))
  if (!absence) {
    throw createError({ status: 404, message: 'Absence not found' })
  }
  if (absence.userId !== actorId && !hasRole(role, 'admin')) {
    throw createError({ status: 403, message: 'Only admins remove the absences of other members' })
  }
  await db.transaction(async (tx) => {
    await tx.delete(absences).where(and(eq(absences.workspaceId, workspaceId), eq(absences.id, absenceId)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'absence', entityId: absenceId, action: 'deleted' })
  })
}

/**
 * Open tasks assigned to each member of the workspace (agents and disabled accounts left out), counted by due date:
 * overdue, due today or in the next six days, later or without due date. A task due while its assignee is away is flagged.
 */
export async function getWorkload(db: Db, actorId: string, workspaceId: string, today = isoDate(new Date())) {
  const { role, visible } = await requireReader(db, workspaceId, actorId)
  requireNotGuest(role)
  const weekEnd = isoDate(new Date(new Date(`${today}T00:00:00Z`).getTime() + 6 * 86400000))
  const [people, open, away] = await Promise.all([
    db
      .select({ userId: users.id, name: users.name, email: users.email })
      .from(members)
      .innerJoin(users, eq(users.id, members.userId))
      .leftJoin(agents, eq(agents.userId, users.id))
      .where(and(eq(members.workspaceId, workspaceId), isNull(agents.userId), isNull(users.disabledAt)))
      .orderBy(asc(users.name)),
    db
      .select({ id: tasks.id, assigneeId: tasks.assigneeId, projectKey: projects.key, number: tasks.number, title: tasks.title, dueDate: tasks.dueDate })
      .from(tasks)
      .innerJoin(projects, eq(projects.id, tasks.projectId))
      .where(and(
        eq(tasks.workspaceId, workspaceId),
        isNotNull(tasks.assigneeId),
        notInArray(tasks.status, closedTaskStatuses),
        isNull(projects.archivedAt),
        visible(tasks.projectId)
      ))
      .orderBy(sql`${tasks.dueDate} asc nulls last`, asc(projects.key), asc(tasks.number)),
    currentAbsences(db, actorId, role, workspaceId, today)
  ])
  const tasksOf = Map.groupBy(open, task => task.assigneeId)
  const absencesOf = Map.groupBy(away, absence => absence.userId)
  return people.map((person) => {
    const own = absencesOf.get(person.userId) ?? []
    const assigned = (tasksOf.get(person.userId) ?? []).map(({ assigneeId: _, projectKey, number, ...task }) => ({
      ...task,
      ref: `${projectKey}-${number}`,
      duringAbsence: !!task.dueDate && !!absenceOn(own, person.userId, task.dueDate)
    }))
    return {
      ...person,
      overdue: assigned.filter(task => task.dueDate && task.dueDate < today).length,
      dueThisWeek: assigned.filter(task => task.dueDate && task.dueDate >= today && task.dueDate <= weekEnd).length,
      later: assigned.filter(task => !task.dueDate || task.dueDate > weekEnd).length,
      dueWhileAway: assigned.filter(task => task.duringAbsence).length,
      absences: own.map(({ userId: _, ...absence }) => absence),
      tasks: assigned
    }
  })
}
