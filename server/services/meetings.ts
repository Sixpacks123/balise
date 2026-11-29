import { and, asc, desc, eq, gte, inArray } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { CreateMeetingInput, MeetingLocale, UpdateMeetingInput } from '#shared/schemas/meetings'
import { parseActions, resolveMention, sameAction } from '#shared/utils/actions'
import type { Db, Tx } from '../db'
import { meetingActions, meetingParticipants, meetings, notifications, projects, tasks } from '../db/schema'
import { getProjectRole, requireProjectRole, requireReader, type Role } from './access'
import { logActivity } from './activity'
import { listMembers } from './members'
import { notifyUser } from './notifications'
import { createTask } from './tasks'

const columns = {
  id: meetings.id,
  projectId: meetings.projectId,
  title: meetings.title,
  startsAt: meetings.startsAt,
  durationMinutes: meetings.durationMinutes,
  location: meetings.location,
  agenda: meetings.agenda,
  notes: meetings.notes,
  guests: meetings.guests,
  createdAt: meetings.createdAt,
  updatedAt: meetings.updatedAt
}

function notFound(): never {
  throw createError({ status: 404, message: 'Meeting not found' })
}

/** Role on the project of a meeting, which answers 404 when the actor cannot see it. */
async function requireOnMeeting(db: Db, actorId: string, workspaceId: string, meetingId: string, minimum: Role) {
  const [row] = await db.select({ projectId: meetings.projectId }).from(meetings).where(and(eq(meetings.workspaceId, workspaceId), eq(meetings.id, meetingId)))
  if (!row) {
    notFound()
  }
  await requireProjectRole(db, workspaceId, row.projectId, actorId, minimum)
  return row.projectId
}

/** Participants are members who can see the project, invited guests included. */
async function assertParticipants(db: Db, workspaceId: string, projectId: string, userIds: string[] | undefined) {
  for (const userId of new Set(userIds)) {
    if (!await getProjectRole(db, workspaceId, projectId, userId)) {
      throw createError({ status: 400, message: 'A participant has no access to this project' })
    }
  }
}

async function projectPeople<T extends { userId: string, agent: unknown }>(db: Db, workspaceId: string, projectId: string, people: T[]) {
  const humans = people.filter(person => !person.agent)
  const roles = await Promise.all(humans.map(person => getProjectRole(db, workspaceId, projectId, person.userId)))
  return humans.filter((_, index) => roles[index])
}

async function participantsOf(db: Db, workspaceId: string, meetingIds: string[]) {
  const rows = meetingIds.length
    ? await db.select({ meetingId: meetingParticipants.meetingId, userId: meetingParticipants.userId }).from(meetingParticipants).where(and(eq(meetingParticipants.workspaceId, workspaceId), inArray(meetingParticipants.meetingId, meetingIds)))
    : []
  return (meetingId: string) => rows.filter(row => row.meetingId === meetingId).map(row => row.userId)
}

/** Adds the new participants and invites them, leaving out the actor. */
async function setParticipants(tx: Tx, actorId: string, workspaceId: string, meetingId: string, userIds: string[]) {
  const before = await tx.select({ userId: meetingParticipants.userId }).from(meetingParticipants).where(and(eq(meetingParticipants.workspaceId, workspaceId), eq(meetingParticipants.meetingId, meetingId)))
  await tx.delete(meetingParticipants).where(and(eq(meetingParticipants.workspaceId, workspaceId), eq(meetingParticipants.meetingId, meetingId)))
  const ids = [...new Set(userIds)]
  if (!ids.length) {
    return
  }
  await tx.insert(meetingParticipants).values(ids.map(userId => ({ workspaceId, meetingId, userId })))
  for (const userId of ids.filter(id => id !== actorId && !before.some(row => row.userId === id))) {
    const created = await tx
      .insert(notifications)
      .values({ workspaceId, userId, meetingId, kind: 'meeting_invited', key: `meeting_invited:${meetingId}` })
      .onConflictDoNothing()
      .returning({ id: notifications.id })
    if (created.length) {
      await notifyUser(tx, workspaceId, userId)
    }
  }
}

export async function listMeetings(db: Db, actorId: string, workspaceId: string, projectId: string) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'viewer')
  const rows = await db
    .select(columns)
    .from(meetings)
    .where(and(eq(meetings.workspaceId, workspaceId), eq(meetings.projectId, projectId)))
    .orderBy(desc(meetings.startsAt))
  const participants = await participantsOf(db, workspaceId, rows.map(row => row.id))
  return rows.map(row => ({ ...row, participantIds: participants(row.id) }))
}

/** Meetings since a date across the projects the actor sees, or in one project: for calendars. */
export async function listMeetingsSince(db: Db, actorId: string, workspaceId: string, since: Date, projectId?: string) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  return db
    .select({ id: meetings.id, projectId: meetings.projectId, title: meetings.title, startsAt: meetings.startsAt, durationMinutes: meetings.durationMinutes, location: meetings.location })
    .from(meetings)
    .where(and(eq(meetings.workspaceId, workspaceId), visible(meetings.projectId), projectId ? eq(meetings.projectId, projectId) : undefined, gte(meetings.startsAt, since)))
    .orderBy(asc(meetings.startsAt))
    .limit(500)
}

/** The project of a meeting the actor can see, without loading the meeting. */
export function meetingProjectId(db: Db, actorId: string, workspaceId: string, meetingId: string) {
  return requireOnMeeting(db, actorId, workspaceId, meetingId, 'viewer')
}

/** A meeting with the action lines of its notes, and the task each one became. */
export async function getMeeting(db: Db, actorId: string, workspaceId: string, meetingId: string) {
  const projectId = await requireOnMeeting(db, actorId, workspaceId, meetingId, 'viewer')
  const [[meeting], participants, converted, members] = await Promise.all([
    db.select(columns).from(meetings).where(and(eq(meetings.workspaceId, workspaceId), eq(meetings.id, meetingId))),
    participantsOf(db, workspaceId, [meetingId]),
    db
      .select({ text: meetingActions.text, taskId: tasks.id, key: projects.key, number: tasks.number, status: tasks.status })
      .from(meetingActions)
      .leftJoin(tasks, eq(tasks.id, meetingActions.taskId))
      .leftJoin(projects, eq(projects.id, tasks.projectId))
      .where(and(eq(meetingActions.workspaceId, workspaceId), eq(meetingActions.meetingId, meetingId)))
      .orderBy(asc(meetingActions.createdAt)),
    listMembers(db, actorId, workspaceId)
  ])
  if (!meeting) {
    notFound()
  }
  const today = meeting.startsAt.toISOString().slice(0, 10)
  const parsed = parseActions(meeting.notes, today)
  // Mentions only resolve to members who can see the project, as the task is assigned to them.
  const people = parsed.some(action => action.mention) ? await projectPeople(db, workspaceId, projectId, members) : []
  // An action is matched to its task by its text, or by its title once the line was edited.
  const rows = converted.map(row => ({ ...row, title: parseActions(`Action: ${row.text}`, today)[0]?.title ?? row.text }))
  const used = new Set(rows.filter(row => parsed.some(action => action.text === row.text)))
  const actions = parsed.map((action) => {
    let done = rows.find(row => row.text === action.text)
    if (!done) {
      done = rows.find(row => !used.has(row) && sameAction(row.title, action.title))
      if (done) used.add(done)
    }
    return {
      ...action,
      assigneeId: action.mention ? resolveMention(action.mention, people)?.userId ?? null : null,
      converted: !!done,
      task: done?.taskId ? { id: done.taskId, ref: `${done.key}-${done.number}`, status: done.status! } : null
    }
  })
  return { ...meeting, projectId, participantIds: participants(meetingId), actions }
}

export async function createMeeting(db: Db, actorId: string, workspaceId: string, input: CreateMeetingInput) {
  await requireProjectRole(db, workspaceId, input.projectId, actorId, 'member')
  await assertParticipants(db, workspaceId, input.projectId, input.participantIds)
  const { participantIds, ...fields } = input
  const id = await db.transaction(async (tx) => {
    const [row] = await tx.insert(meetings).values({ ...fields, workspaceId, createdById: actorId }).returning({ id: meetings.id, title: meetings.title })
    await setParticipants(tx, actorId, workspaceId, row!.id, participantIds)
    await logActivity(tx, { workspaceId, actorId, entityType: 'meeting', entityId: row!.id, action: 'created', data: { title: row!.title } })
    return row!.id
  })
  return getMeeting(db, actorId, workspaceId, id)
}

export async function updateMeeting(db: Db, actorId: string, workspaceId: string, meetingId: string, input: UpdateMeetingInput) {
  const projectId = await requireOnMeeting(db, actorId, workspaceId, meetingId, 'member')
  await assertParticipants(db, workspaceId, projectId, input.participantIds)
  const { participantIds, ...fields } = input
  await db.transaction(async (tx) => {
    const [row] = await tx
      .update(meetings)
      .set({ ...fields, updatedAt: new Date() })
      .where(and(eq(meetings.workspaceId, workspaceId), eq(meetings.id, meetingId)))
      .returning({ title: meetings.title })
    if (!row) {
      notFound()
    }
    if (participantIds) {
      await setParticipants(tx, actorId, workspaceId, meetingId, participantIds)
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'meeting', entityId: meetingId, action: 'updated', data: { title: row.title, fields: Object.keys(input) } })
  })
  return getMeeting(db, actorId, workspaceId, meetingId)
}

export async function deleteMeeting(db: Db, actorId: string, workspaceId: string, meetingId: string) {
  await requireOnMeeting(db, actorId, workspaceId, meetingId, 'member')
  await db.transaction(async (tx) => {
    const [row] = await tx.delete(meetings).where(and(eq(meetings.workspaceId, workspaceId), eq(meetings.id, meetingId))).returning({ title: meetings.title })
    if (!row) {
      notFound()
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'meeting', entityId: meetingId, action: 'deleted', data: { title: row.title } })
  })
}

/**
 * Turns chosen action lines of the notes into tasks of the project, assigned to the member they mention when
 * that member sees the project. A line already turned into a task is skipped.
 */
export async function createMeetingTasks(db: Db, actorId: string, workspaceId: string, meetingId: string, texts: string[]) {
  const meeting = await getMeeting(db, actorId, workspaceId, meetingId)
  await requireProjectRole(db, workspaceId, meeting.projectId, actorId, 'member')
  if (!texts.every(text => meeting.actions.some(action => action.text === text))) {
    throw createError({ status: 400, message: 'Unknown action: save the notes first' })
  }
  const chosen = meeting.actions.filter(action => texts.includes(action.text) && !action.converted)
  for (const action of chosen) {
    const [reserved] = await db.insert(meetingActions).values({ workspaceId, meetingId, text: action.text }).onConflictDoNothing().returning({ id: meetingActions.id })
    if (!reserved) {
      continue
    }
    try {
      const task = await createTask(db, actorId, workspaceId, {
        projectId: meeting.projectId,
        parentId: null,
        title: action.title,
        description: '',
        status: 'todo',
        priority: 'none',
        assigneeId: action.assigneeId,
        dueDate: action.due,
        recurrence: null,
        labelIds: [],
        milestoneId: null,
        cycleId: null,
        releaseIds: []
      })
      await db.update(meetingActions).set({ taskId: task.id }).where(and(eq(meetingActions.workspaceId, workspaceId), eq(meetingActions.id, reserved.id)))
    } catch (error) {
      await db.delete(meetingActions).where(and(eq(meetingActions.workspaceId, workspaceId), eq(meetingActions.id, reserved.id)))
      throw error
    }
  }
  if (chosen.length) {
    await db.transaction(tx => logActivity(tx, { workspaceId, actorId, entityType: 'meeting', entityId: meetingId, action: 'updated', data: { title: meeting.title, fields: ['actions'] } }))
  }
  return getMeeting(db, actorId, workspaceId, meetingId)
}

const markdownLabels: Record<MeetingLocale, Record<'when' | 'minutes' | 'where' | 'participants' | 'agenda' | 'notes' | 'actions', string>> = {
  en: { when: 'Date:', minutes: 'min', where: 'Location:', participants: 'Participants:', agenda: 'Agenda', notes: 'Notes', actions: 'Actions' },
  fr: { when: 'Date :', minutes: 'min', where: 'Lieu :', participants: 'Participants :', agenda: 'Ordre du jour', notes: 'Compte rendu', actions: 'Actions' }
}

/** The minutes of a meeting as Markdown, for the export and the email to participants. */
export async function meetingMarkdown(db: Db, actorId: string, workspaceId: string, meetingId: string, locale: MeetingLocale, timeZone = 'UTC') {
  const [meeting, people] = await Promise.all([getMeeting(db, actorId, workspaceId, meetingId), listMembers(db, actorId, workspaceId)])
  const say = markdownLabels[locale]
  const when = new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeStyle: 'short', timeZone }).format(meeting.startsAt)
  const names = [...people.filter(person => meeting.participantIds.includes(person.userId)).map(person => person.name), ...meeting.guests]
  const sections = [
    `# ${meeting.title}`,
    [`- ${say.when} ${when} (${meeting.durationMinutes} ${say.minutes})`, meeting.location && `- ${say.where} ${meeting.location}`, names.length && `- ${say.participants} ${names.join(', ')}`].filter(Boolean).join('\n'),
    meeting.agenda.length && `## ${say.agenda}\n\n${meeting.agenda.map((item, i) => `${i + 1}. ${item}`).join('\n')}`,
    meeting.notes.trim() && `## ${say.notes}\n\n${meeting.notes.trim()}`,
    meeting.actions.length && `## ${say.actions}\n\n${meeting.actions.map(action => `- [${action.task?.status === 'done' ? 'x' : ' '}] ${action.title}${action.task ? ` (${action.task.ref})` : ''}`).join('\n')}`
  ]
  return { meeting, people, markdown: `${sections.filter(Boolean).join('\n\n')}\n` }
}

/** Emails the minutes to the participants who have an account. Returns how many emails left. */
export async function sendMeetingMinutes(db: Db, actorId: string, workspaceId: string, meetingId: string, locale: MeetingLocale, timeZone: string, send: (mail: { to: string, subject: string, text: string }) => Promise<boolean>) {
  const { meeting, people, markdown } = await meetingMarkdown(db, actorId, workspaceId, meetingId, locale, timeZone)
  await requireProjectRole(db, workspaceId, meeting.projectId, actorId, 'member')
  const recipients = people.filter(person => meeting.participantIds.includes(person.userId) && !person.agent)
  let sent = 0
  for (const person of recipients) {
    const ok = await send({ to: person.email, subject: meeting.title, text: markdown }).catch(() => {
      console.error('[mail] meeting minutes email failed')
      return false
    })
    sent += ok ? 1 : 0
  }
  return { sent }
}
