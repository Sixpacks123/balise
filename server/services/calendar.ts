import { and, asc, eq, gte } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import { taskStatuses } from '#shared/schemas/tasks'
import type { CalendarLocale, CreateCalendarFeedInput, UpdateCalendarFeedInput } from '#shared/schemas/calendar'
import type { Db } from '../db'
import { calendarFeeds, projects, reminders, tasks, workspaces } from '../db/schema'
import { requireProjectRole, requireReader } from './access'
import { getInstanceName } from './admin'
import { listMeetingsSince } from './meetings'
import { renderCalendar, type CalendarEvent } from './ical'
import * as planning from './planning'
import { listProjects } from './projects'
import { generateToken, hashToken } from './secrets'
import { listTasks } from './tasks'
import { listTodos } from './todos'

const columns = {
  id: calendarFeeds.id,
  projectId: calendarFeeds.projectId,
  include: calendarFeeds.include,
  locale: calendarFeeds.locale,
  lastUsedAt: calendarFeeds.lastUsedAt,
  createdAt: calendarFeeds.createdAt
}

/** Calendar feeds are personal: each member sees and manages only theirs. */
export async function listCalendarFeeds(db: Db, actorId: string, workspaceId: string) {
  await requireReader(db, workspaceId, actorId)
  return db
    .select(columns)
    .from(calendarFeeds)
    .where(and(eq(calendarFeeds.workspaceId, workspaceId), eq(calendarFeeds.userId, actorId)))
    .orderBy(asc(calendarFeeds.createdAt))
}

/** Creates the feed, or gives the existing one a new token: the previous URL stops working. */
export async function createCalendarFeed(db: Db, actorId: string, workspaceId: string, input: CreateCalendarFeedInput) {
  await requireReader(db, workspaceId, actorId)
  if (input.projectId) {
    await requireProjectRole(db, workspaceId, input.projectId, actorId, 'viewer')
  }
  const token = generateToken('cal_')
  const values = { workspaceId, userId: actorId, projectId: input.projectId, tokenHash: hashToken(token), include: input.projectId ? ['planning' as const] : input.include, locale: input.locale }
  const [feed] = await db
    .insert(calendarFeeds)
    .values(values)
    .onConflictDoUpdate({ target: [calendarFeeds.workspaceId, calendarFeeds.userId, calendarFeeds.projectId], set: { ...values, lastUsedAt: null, createdAt: new Date() } })
    .returning(columns)
  return { feed: feed!, token }
}

export async function updateCalendarFeed(db: Db, actorId: string, workspaceId: string, feedId: string, input: UpdateCalendarFeedInput) {
  await requireReader(db, workspaceId, actorId)
  const [feed] = await db
    .update(calendarFeeds)
    .set(input)
    .where(and(eq(calendarFeeds.workspaceId, workspaceId), eq(calendarFeeds.userId, actorId), eq(calendarFeeds.id, feedId)))
    .returning(columns)
  if (!feed) {
    throw createError({ status: 404, message: 'Calendar feed not found' })
  }
  return feed
}

export async function deleteCalendarFeed(db: Db, actorId: string, workspaceId: string, feedId: string) {
  await requireReader(db, workspaceId, actorId)
  const [feed] = await db
    .delete(calendarFeeds)
    .where(and(eq(calendarFeeds.workspaceId, workspaceId), eq(calendarFeeds.userId, actorId), eq(calendarFeeds.id, feedId)))
    .returning({ id: calendarFeeds.id })
  if (!feed) {
    throw createError({ status: 404, message: 'Calendar feed not found' })
  }
}

const texts: Record<CalendarLocale, Record<'milestone' | 'release' | 'cycle' | 'reminder' | 'todo', string>> = {
  en: { milestone: 'Milestone: {name}', release: 'Release {name}', cycle: 'Cycle: {name}', reminder: 'Reminder: {name}', todo: 'To-do: {name}' },
  fr: { milestone: 'Jalon : {name}', release: 'Release {name}', cycle: 'Cycle : {name}', reminder: 'Rappel : {name}', todo: 'To-do : {name}' }
}

function daysAgo(days: number) {
  return new Date(Date.now() - days * 86_400_000)
}

/**
 * The .ics content of a feed, read with the rights of its owner: a member who lost access to a project
 * no longer sees its events, and a feed whose owner left the workspace answers 404.
 */
export async function renderCalendarFeed(db: Db, token: string, baseUrl: string) {
  const [feed] = await db.select().from(calendarFeeds).where(eq(calendarFeeds.tokenHash, hashToken(token)))
  if (!feed) {
    throw createError({ status: 404, message: 'Calendar not found' })
  }
  const { userId, workspaceId, projectId } = feed
  try {
    await requireReader(db, workspaceId, userId)
    if (projectId) {
      await requireProjectRole(db, workspaceId, projectId, userId, 'viewer')
    }
  } catch {
    throw createError({ status: 404, message: 'Calendar not found' })
  }
  const say = (key: keyof typeof texts.en, name: string) => texts[feed.locale][key].replace('{name}', name)
  const link = (path: string) => new URL(path, baseUrl).toString()
  const since = daysAgo(90).toISOString().slice(0, 10)
  const projectList = await listProjects(db, userId, workspaceId)
  const keyOf = new Map(projectList.map(project => [project.id, project.key]))
  const events: CalendarEvent[] = []

  if (feed.include.includes('tasks') && !projectId) {
    const open = taskStatuses.filter(status => status !== 'done' && status !== 'canceled')
    for (const task of await listTasks(db, userId, workspaceId, { assigneeId: userId, status: open, dueFrom: since, limit: 500 })) {
      const [key, number] = task.ref.split('-')
      events.push({ uid: `task-${task.id}@balise`, summary: `${task.ref} ${task.title}`, date: task.dueDate!, url: link(`/projects/${key}/tasks/${number}`) })
    }
  }

  if (feed.include.includes('reminders') && !projectId) {
    const { visible } = await requireReader(db, workspaceId, userId)
    const rows = await db
      .select({ id: reminders.id, remindAt: reminders.remindAt, key: projects.key, number: tasks.number, title: tasks.title })
      .from(reminders)
      .innerJoin(tasks, and(eq(tasks.id, reminders.taskId), eq(tasks.workspaceId, workspaceId)))
      .innerJoin(projects, eq(projects.id, tasks.projectId))
      .where(and(eq(reminders.workspaceId, workspaceId), eq(reminders.userId, userId), gte(reminders.remindAt, daysAgo(30)), visible(tasks.projectId)))
      .orderBy(asc(reminders.remindAt))
      .limit(500)
    for (const row of rows) {
      events.push({ uid: `reminder-${row.id}@balise`, summary: say('reminder', `${row.key}-${row.number} ${row.title}`), at: row.remindAt, minutes: 15, url: link(`/projects/${row.key}/tasks/${row.number}`) })
    }
  }

  if (feed.include.includes('todos') && !projectId) {
    for (const todo of await listTodos(db, userId, workspaceId, { done: false })) {
      if (todo.dueDate) {
        events.push({ uid: `todo-${todo.id}@balise`, summary: say('todo', todo.title), date: todo.dueDate, url: link('/todos') })
      }
    }
  }

  if (feed.include.includes('planning')) {
    const scope = projectId ?? undefined
    const [milestones, releases, cycles] = await Promise.all([
      planning.listMilestones(db, userId, workspaceId, scope),
      planning.listReleases(db, userId, workspaceId, scope),
      planning.listCycles(db, userId, workspaceId, scope)
    ])
    const roadmap = (id: string) => link(`/projects/${keyOf.get(id)}/roadmap`)
    for (const milestone of milestones) {
      if (milestone.targetDate) {
        events.push({ uid: `milestone-${milestone.id}@balise`, summary: say('milestone', milestone.name), date: milestone.targetDate, url: roadmap(milestone.projectId), description: milestone.description || undefined })
      }
    }
    for (const release of releases) {
      const date = release.releasedAt?.toISOString().slice(0, 10) ?? release.targetDate
      if (date) {
        events.push({ uid: `release-${release.id}@balise`, summary: say('release', release.name), date, url: roadmap(release.projectId), description: release.description || undefined })
      }
    }
    for (const cycle of cycles) {
      events.push({ uid: `cycle-${cycle.id}@balise`, summary: say('cycle', cycle.name), date: cycle.startDate, endDate: cycle.endDate, url: cycle.projectId ? link(`/projects/${keyOf.get(cycle.projectId)}/cycles`) : undefined })
    }
    for (const meeting of await listMeetingsSince(db, userId, workspaceId, daysAgo(90), scope)) {
      events.push({
        uid: `meeting-${meeting.id}@balise`,
        summary: meeting.title,
        at: meeting.startsAt,
        minutes: meeting.durationMinutes,
        url: link(`/projects/${keyOf.get(meeting.projectId)}/meetings?meeting=${meeting.id}`),
        description: meeting.location || undefined
      })
    }
  }

  const [workspace] = await db.select({ name: workspaces.name }).from(workspaces).where(eq(workspaces.id, workspaceId))
  const project = projectList.find(p => p.id === projectId)
  await db.update(calendarFeeds).set({ lastUsedAt: new Date() }).where(and(eq(calendarFeeds.workspaceId, workspaceId), eq(calendarFeeds.id, feed.id)))
  return renderCalendar(`${await getInstanceName(db)} · ${project?.name ?? workspace!.name}`, events)
}
