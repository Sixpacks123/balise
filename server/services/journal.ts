import { aliasedTable, and, asc, eq, gte, inArray, isNotNull, lt, notExists, notInArray, or, sql } from 'drizzle-orm'
import type { AnyPgColumn } from 'drizzle-orm/pg-core'
import { journalMergeRequestActions, journalTaskActions, type JournalMergeRequestAction, type JournalQuery, type JournalTaskAction, type TeamJournalQuery } from '#shared/schemas/journal'
import type { TaskStatus } from '#shared/schemas/tasks'
import type { Db } from '../db'
import { activityLog, gitlabItems, gitlabLinks, journalNotes, members, projects, taskDependencies, tasks, users } from '../db/schema'
import { requireProjectRole, requireReader, requireRole, type ProjectScope } from './access'
import { publishPersonalEvent } from './activity'

type Period = { from: string, to: string, timeZone: string }

/** Whose work, and where: one member or all of them, in the projects they may see or in one project. */
type Scope = { workspaceId: string, visible: ProjectScope, userId?: string, projectId?: string }

type ProjectRef = { id: string, key: string, name: string }

type Entry = { day: string, userId: string, project: ProjectRef } & (
  | { kind: 'task', id: string, ref: string, title: string, action: JournalTaskAction }
  | { kind: 'merge_request', id: string, iid: string, title: string, url: string, action: JournalMergeRequestAction }
  | { kind: 'commit', id: string, sha: string, title: string, url: string, branch: string | null }
)

const closedStatuses: TaskStatus[] = ['done', 'canceled']

// Days are counted in the reader's time zone, on the server as in the browser.
function within(period: Period, column: AnyPgColumn) {
  return and(
    gte(column, sql`(${period.from}::date::timestamp at time zone ${period.timeZone})`),
    lt(column, sql`((${period.to}::date + 1)::timestamp at time zone ${period.timeZone})`)
  )
}

function dayOf(period: Period, column: AnyPgColumn) {
  return sql<string>`to_char(${column} at time zone ${period.timeZone}, 'YYYY-MM-DD')`
}

const projectColumns = { id: projects.id, key: projects.key, name: projects.name }

/** Tasks created, started, done or commented, from the activity log. */
async function taskEntries(db: Db, scope: Scope, period: Period): Promise<Entry[]> {
  const taskId = sql`case when ${activityLog.entityType} = 'comment' then (${activityLog.data}->>'taskId')::uuid else ${activityLog.entityId} end`
  const status = sql<string | null>`${activityLog.data}->>'status'`
  const rows = await db
    .select({ day: dayOf(period, activityLog.createdAt), userId: members.userId, entityType: activityLog.entityType, action: activityLog.action, status, id: tasks.id, number: tasks.number, title: tasks.title, project: projectColumns })
    .from(activityLog)
    .innerJoin(members, and(eq(members.workspaceId, scope.workspaceId), eq(members.userId, activityLog.actorId)))
    .innerJoin(tasks, and(eq(tasks.workspaceId, scope.workspaceId), eq(tasks.id, taskId)))
    .innerJoin(projects, and(eq(projects.workspaceId, scope.workspaceId), eq(projects.id, tasks.projectId)))
    .where(and(
      eq(activityLog.workspaceId, scope.workspaceId),
      within(period, activityLog.createdAt),
      scope.userId ? eq(activityLog.actorId, scope.userId) : undefined,
      scope.projectId ? eq(tasks.projectId, scope.projectId) : undefined,
      scope.visible(tasks.projectId),
      or(
        and(eq(activityLog.entityType, 'task'), eq(activityLog.action, 'created')),
        and(eq(activityLog.entityType, 'task'), eq(activityLog.action, 'updated'), inArray(status, ['in_progress', 'done'])),
        and(eq(activityLog.entityType, 'comment'), eq(activityLog.action, 'created'))
      )
    ))
    .orderBy(asc(activityLog.createdAt))
  return rows.map(({ entityType, action, status, number, ...row }) => ({
    ...row,
    kind: 'task',
    ref: `${row.project.key}-${number}`,
    action: entityType === 'comment' ? 'commented' : action === 'created' ? 'created' : status === 'done' ? 'done' : 'started'
  }))
}

function gitlabScope(scope: Scope, kind: 'merge_request' | 'commit') {
  return and(
    eq(gitlabItems.workspaceId, scope.workspaceId),
    eq(gitlabItems.kind, kind),
    scope.userId ? eq(users.id, scope.userId) : undefined,
    scope.projectId ? eq(gitlabLinks.projectId, scope.projectId) : undefined,
    scope.visible(gitlabLinks.projectId)
  )
}

/**
 * Merge requests opened or merged by the member, and those they review that moved that day:
 * GitLab keeps no review history, so a review counts on the day the merge request last changed.
 */
async function mergeRequestEntries(db: Db, scope: Scope, period: Period): Promise<Entry[]> {
  const reviewing = sql`${gitlabItems.reviewers} @> jsonb_build_array(jsonb_build_object('id', ${users.gitlabUserId}))`
  const rows = await db
    .select({ id: gitlabItems.id, iid: gitlabItems.externalId, title: gitlabItems.title, url: gitlabItems.url, state: gitlabItems.state, authorId: gitlabItems.authorId, gitlabUserId: users.gitlabUserId, userId: users.id, opened: dayOf(period, gitlabItems.openedAt), updated: dayOf(period, gitlabItems.updatedAt), project: projectColumns })
    .from(gitlabItems)
    .innerJoin(gitlabLinks, and(eq(gitlabLinks.workspaceId, scope.workspaceId), eq(gitlabLinks.id, gitlabItems.linkId)))
    .innerJoin(projects, and(eq(projects.workspaceId, scope.workspaceId), eq(projects.id, gitlabLinks.projectId)))
    .innerJoin(members, eq(members.workspaceId, scope.workspaceId))
    .innerJoin(users, and(eq(users.id, members.userId), isNotNull(users.gitlabUserId), or(eq(gitlabItems.authorId, users.gitlabUserId), reviewing)))
    .where(and(
      gitlabScope(scope, 'merge_request'),
      or(within(period, gitlabItems.openedAt), within(period, gitlabItems.updatedAt))
    ))
    .orderBy(asc(gitlabItems.updatedAt))
  const inPeriod = (day: string | null): day is string => day !== null && day >= period.from && day <= period.to
  return rows.flatMap(({ authorId, gitlabUserId, state, opened, updated, ...row }) => {
    const authored = authorId === gitlabUserId
    const events: { day: string, action: JournalMergeRequestAction }[] = [
      ...authored && inPeriod(opened) ? [{ day: opened, action: 'opened' as const }] : [],
      ...authored && state === 'merged' && inPeriod(updated) ? [{ day: updated, action: 'merged' as const }] : [],
      ...!authored && inPeriod(updated) ? [{ day: updated, action: 'reviewed' as const }] : []
    ]
    return events.map(event => ({ ...row, ...event, kind: 'merge_request' as const }))
  })
}

/** Commits the member wrote, by email, or pushed, by GitLab account, when no member wrote them. */
async function commitEntries(db: Db, scope: Scope, period: Period): Promise<Entry[]> {
  const writerMember = aliasedTable(members, 'writer_member')
  const writer = aliasedTable(users, 'writer')
  const writtenByMember = db
    .select({ id: writer.id })
    .from(writerMember)
    .innerJoin(writer, eq(writer.id, writerMember.userId))
    .where(and(eq(writerMember.workspaceId, scope.workspaceId), eq(sql`lower(${writer.email})`, gitlabItems.authorEmail)))
  const rows = await db
    .select({ day: dayOf(period, gitlabItems.updatedAt), id: gitlabItems.id, sha: gitlabItems.externalId, title: gitlabItems.title, url: gitlabItems.url, branch: gitlabItems.ref, userId: users.id, project: projectColumns })
    .from(gitlabItems)
    .innerJoin(gitlabLinks, and(eq(gitlabLinks.workspaceId, scope.workspaceId), eq(gitlabLinks.id, gitlabItems.linkId)))
    .innerJoin(projects, and(eq(projects.workspaceId, scope.workspaceId), eq(projects.id, gitlabLinks.projectId)))
    .innerJoin(members, eq(members.workspaceId, scope.workspaceId))
    .innerJoin(users, and(eq(users.id, members.userId), or(eq(gitlabItems.authorEmail, sql`lower(${users.email})`), and(eq(gitlabItems.authorId, users.gitlabUserId), notExists(writtenByMember)))))
    .where(and(gitlabScope(scope, 'commit'), within(period, gitlabItems.updatedAt)))
    .orderBy(asc(gitlabItems.updatedAt))
  return rows.map(row => ({ ...row, kind: 'commit', sha: row.sha.slice(0, 8) }))
}

async function collect(db: Db, scope: Scope, period: Period) {
  return (await Promise.all([taskEntries(db, scope, period), mergeRequestEntries(db, scope, period), commitEntries(db, scope, period)])).flat()
}

/** Actions on one item, in a fixed order, once each. */
function merged<T extends { id: string, action: A }, A extends string>(entries: T[], order: readonly A[]) {
  const byId = new Map<string, Omit<T, 'action'> & { actions: A[] }>()
  for (const { action, ...entry } of entries) {
    const item = byId.get(entry.id) ?? { ...entry, actions: [] }
    item.actions = order.filter(value => value === action || item.actions.includes(value))
    byId.set(entry.id, item)
  }
  return [...byId.values()]
}

function work(entries: Entry[]) {
  const pick = <K extends Entry['kind']>(kind: K) => entries.filter((entry): entry is Extract<Entry, { kind: K }> => entry.kind === kind)
  return {
    tasks: merged(pick('task'), journalTaskActions).map(({ ref, title, actions }) => ({ ref, title, actions })),
    mergeRequests: merged(pick('merge_request'), journalMergeRequestActions).map(({ iid, title, url, actions }) => ({ iid, title, url, actions })),
    commits: pick('commit').map(({ sha, title, url, branch }) => ({ sha, title, url, branch }))
  }
}

function byProject(entries: Entry[]) {
  const projectIds = [...new Set(entries.map(entry => entry.project.id))]
  return projectIds
    .map(id => ({ ...entries.find(entry => entry.project.id === id)!.project, ...work(entries.filter(entry => entry.project.id === id)) }))
    .sort((a, b) => a.key.localeCompare(b.key))
}

function eachDay(from: string, to: string) {
  const days: string[] = []
  for (let day = new Date(`${from}T00:00:00Z`); day <= new Date(`${to}T00:00:00Z`); day.setUTCDate(day.getUTCDate() + 1)) {
    days.push(day.toISOString().slice(0, 10))
  }
  return days
}

/** Open tasks of the member waiting on another unfinished task. */
async function blockedTasks(db: Db, workspaceId: string, userId: string, visible: ProjectScope) {
  const blocker = aliasedTable(tasks, 'blocker')
  const blockerProject = aliasedTable(projects, 'blocker_project')
  const rows = await db
    .select({ id: tasks.id, key: projects.key, number: tasks.number, title: tasks.title, blockerKey: blockerProject.key, blockerNumber: blocker.number })
    .from(taskDependencies)
    .innerJoin(tasks, and(eq(tasks.workspaceId, workspaceId), eq(tasks.id, taskDependencies.blockedId)))
    .innerJoin(projects, and(eq(projects.workspaceId, workspaceId), eq(projects.id, tasks.projectId)))
    .innerJoin(blocker, and(eq(blocker.workspaceId, workspaceId), eq(blocker.id, taskDependencies.blockerId)))
    .innerJoin(blockerProject, and(eq(blockerProject.workspaceId, workspaceId), eq(blockerProject.id, blocker.projectId)))
    .where(and(
      eq(taskDependencies.workspaceId, workspaceId),
      eq(tasks.assigneeId, userId),
      notInArray(tasks.status, closedStatuses),
      notInArray(blocker.status, closedStatuses),
      visible(tasks.projectId),
      visible(blocker.projectId)
    ))
    .orderBy(asc(projects.key), asc(tasks.number), asc(blockerProject.key), asc(blocker.number))
  const blocked = new Map<string, { ref: string, title: string, blockedBy: string[] }>()
  for (const row of rows) {
    const task = blocked.get(row.id) ?? { ref: `${row.key}-${row.number}`, title: row.title, blockedBy: [] }
    task.blockedBy.push(`${row.blockerKey}-${row.blockerNumber}`)
    blocked.set(row.id, task)
  }
  return [...blocked.values()]
}

/** The member's own journal: what they did each day, by project, with their note of the day. */
export async function getJournal(db: Db, actorId: string, workspaceId: string, query: JournalQuery) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  const [entries, notes, blocked, [user]] = await Promise.all([
    collect(db, { workspaceId, visible, userId: actorId }, query),
    db
      .select({ day: journalNotes.day, body: journalNotes.body })
      .from(journalNotes)
      .where(and(eq(journalNotes.workspaceId, workspaceId), eq(journalNotes.userId, actorId), gte(journalNotes.day, query.from), lt(journalNotes.day, sql`${query.to}::date + 1`))),
    blockedTasks(db, workspaceId, actorId, visible),
    db.select({ gitlabUserId: users.gitlabUserId }).from(users).where(eq(users.id, actorId))
  ])
  return {
    from: query.from,
    to: query.to,
    timeZone: query.timeZone,
    gitlabLinked: user?.gitlabUserId != null,
    days: eachDay(query.from, query.to).map(date => ({
      date,
      note: notes.find(note => note.day === date)?.body ?? '',
      projects: byProject(entries.filter(entry => entry.day === date))
    })),
    blocked
  }
}

/** What each member did in a project on a day, for whoever leads the daily. Notes stay personal. */
export async function getTeamJournal(db: Db, actorId: string, workspaceId: string, projectId: string, query: TeamJournalQuery) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'member')
  // The project is visible to the actor: no further scope is needed inside it.
  const entries = await collect(db, { workspaceId, projectId, visible: () => undefined }, { from: query.date, to: query.date, timeZone: query.timeZone })
  const userIds = [...new Set(entries.map(entry => entry.userId))]
  const people = userIds.length ? await db.select({ id: users.id, name: users.name, email: users.email }).from(users).where(inArray(users.id, userIds)) : []
  return {
    date: query.date,
    timeZone: query.timeZone,
    members: people
      .map(person => ({ userId: person.id, name: person.name, email: person.email, ...work(entries.filter(entry => entry.userId === person.id)) }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }
}

/** An empty note removes the day's note. */
export async function saveJournalNote(db: Db, actorId: string, workspaceId: string, day: string, body: string) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  const own = and(eq(journalNotes.workspaceId, workspaceId), eq(journalNotes.userId, actorId), eq(journalNotes.day, day))
  await db.transaction(async (tx) => {
    if (body.trim()) {
      await tx
        .insert(journalNotes)
        .values({ workspaceId, userId: actorId, day, body })
        .onConflictDoUpdate({ target: [journalNotes.workspaceId, journalNotes.userId, journalNotes.day], set: { body, updatedAt: new Date() } })
    } else {
      await tx.delete(journalNotes).where(own)
    }
    await publishPersonalEvent(tx, workspaceId, 'journal_note', actorId, 'updated')
  })
  return { day, body: body.trim() ? body : '' }
}
