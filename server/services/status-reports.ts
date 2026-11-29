import { and, asc, desc, eq, getTableColumns, gte, inArray, isNull, lt, lte, not, notExists, notInArray, or, sql, type SQL } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { createError } from 'nuxt/server'
import {
  maxReportDays, reportSections, type CreateStatusReportInput, type ReportContent, type ReportLine, type ReportLocale, type ReportPlan,
  type ReportWeather, type SendStatusReportInput, type UpdateStatusReportInput
} from '#shared/schemas/status-reports'
import type { Db } from '../db'
import { activityLog, agents, intakeRequests, members, notifications, projects, statusReports, taskDependencies, tasks, users } from '../db/schema'
import { getProjectRole, hasRole, requireProjectRole, type Role } from './access'
import { logActivity } from './activity'
import { notifyUser } from './notifications'
import { listMilestones, listReleases } from './planning'

const DAY = 86_400_000
/** Days after the end of the period whose due dates the report lists. */
const upcomingDays = 14

function isoDay(date: Date) {
  return date.toISOString().slice(0, 10)
}

function dayStart(day: string) {
  return new Date(`${day}T00:00:00Z`)
}

function addDays(day: string, days: number) {
  return isoDay(new Date(dayStart(day).getTime() + days * DAY))
}

function notFound(): never {
  throw createError({ status: 404, message: 'Status report not found' })
}

function checkPeriod(periodStart: string, periodEnd: string) {
  if (periodStart > periodEnd) {
    throw createError({ status: 400, message: 'The period starts after it ends' })
  }
  if ((dayStart(periodEnd).getTime() - dayStart(periodStart).getTime()) / DAY >= maxReportDays) {
    throw createError({ status: 400, message: `A report covers at most ${maxReportDays} days` })
  }
}

type Project = { id: string, key: string }
type Period = { periodStart: string, periodEnd: string }

/** Lines by reference, or by due date for the sections about due dates. */
async function lines(db: Db, workspaceId: string, project: Project, where: SQL | undefined, byDue = false): Promise<ReportLine[]> {
  const rows = await db
    .select({ taskId: tasks.id, number: tasks.number, title: tasks.title, dueDate: tasks.dueDate, assignee: users.name })
    .from(tasks)
    .leftJoin(users, eq(users.id, tasks.assigneeId))
    .where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.projectId, project.id), where))
    .orderBy(...(byDue ? [asc(tasks.dueDate)] : []), asc(tasks.number))
  return rows.map(({ number, ...row }) => ({ ...row, ref: `${project.key}-${number}` }))
}

async function openPlans(db: Db, actorId: string, workspaceId: string, projectId: string): Promise<ReportPlan[]> {
  const [milestones, releases] = await Promise.all([
    listMilestones(db, actorId, workspaceId, projectId),
    listReleases(db, actorId, workspaceId, projectId)
  ])
  return [
    ...milestones.filter(item => !item.closedAt).map(item => ({ ...item, kind: 'milestone' as const })),
    ...releases.filter(item => !item.releasedAt).map(item => ({ ...item, kind: 'release' as const }))
  ]
    .map(item => ({ kind: item.kind, name: item.name, targetDate: item.targetDate, health: item.health, done: item.progress.done, total: item.progress.total }))
    .sort((a, b) => (a.targetDate ?? '9999').localeCompare(b.targetDate ?? '9999'))
}

/**
 * The computed part of a report. Done means moved to done during the period; overdue and upcoming
 * are measured against the last day of the period; blocked tasks wait on a blocker still open.
 */
export async function computeReport(db: Db, actorId: string, workspaceId: string, project: Project, period: Period): Promise<ReportContent> {
  const from = dayStart(period.periodStart)
  const to = dayStart(addDays(period.periodEnd, 1))
  const open = notInArray(tasks.status, ['done', 'canceled'])
  const doneInPeriod = db
    .selectDistinct({ id: activityLog.entityId })
    .from(activityLog)
    .where(and(
      eq(activityLog.workspaceId, workspaceId),
      eq(activityLog.entityType, 'task'),
      eq(activityLog.action, 'updated'),
      sql`${activityLog.data}->>'status' = 'done'`,
      gte(activityLog.createdAt, from),
      lt(activityLog.createdAt, to)
    ))
  const blocker = alias(tasks, 'blocker')
  const blockerProject = alias(projects, 'blocker_project')

  const [done, overdue, upcoming, created, blockers, plans] = await Promise.all([
    lines(db, workspaceId, project, and(eq(tasks.status, 'done'), inArray(tasks.id, doneInPeriod))),
    lines(db, workspaceId, project, and(open, lt(tasks.dueDate, period.periodEnd)), true),
    lines(db, workspaceId, project, and(open, gte(tasks.dueDate, period.periodEnd), lte(tasks.dueDate, addDays(period.periodEnd, upcomingDays))), true),
    lines(db, workspaceId, project, and(gte(tasks.createdAt, from), lt(tasks.createdAt, to))),
    db
      .select({ blockedId: taskDependencies.blockedId, key: blockerProject.key, number: blocker.number })
      .from(taskDependencies)
      .innerJoin(tasks, eq(tasks.id, taskDependencies.blockedId))
      .innerJoin(blocker, eq(blocker.id, taskDependencies.blockerId))
      .innerJoin(blockerProject, eq(blockerProject.id, blocker.projectId))
      .where(and(
        eq(taskDependencies.workspaceId, workspaceId),
        eq(tasks.projectId, project.id),
        open,
        notInArray(blocker.status, ['done', 'canceled']),
        // The report is shown to every reader of the project: a blocker in another, private project stays out.
        or(eq(blocker.projectId, project.id), not(blockerProject.isPrivate))
      ))
      .orderBy(asc(blocker.number)),
    openPlans(db, actorId, workspaceId, project.id)
  ])

  const blockedBy = new Map<string, string[]>()
  for (const row of blockers) {
    blockedBy.set(row.blockedId, [...blockedBy.get(row.blockedId) ?? [], `${row.key}-${row.number}`])
  }
  const blocked = blockedBy.size ? await lines(db, workspaceId, project, inArray(tasks.id, [...blockedBy.keys()])) : []
  const accepted = created.length
    ? await db
        .select({ taskId: intakeRequests.taskId })
        .from(intakeRequests)
        .where(and(eq(intakeRequests.workspaceId, workspaceId), eq(intakeRequests.status, 'accepted'), inArray(intakeRequests.taskId, created.map(line => line.taskId))))
    : []
  const fromIntake = new Set(accepted.map(row => row.taskId))

  return {
    done,
    overdue,
    upcoming,
    blocked: blocked.map(line => ({ ...line, blockedBy: blockedBy.get(line.taskId)! })),
    created: created.map(line => ({ ...line, fromIntake: fromIntake.has(line.taskId) })),
    plans
  }
}

/** The weather the health of the open milestones and releases points to. */
export function suggestWeather(plans: ReportPlan[]): ReportWeather {
  const healths = plans.map(plan => plan.health)
  return healths.includes('at_risk') ? 'stormy' : healths.includes('needs_attention') ? 'cloudy' : 'sunny'
}

function withoutTasks(content: ReportContent, taskIds: string[]): ReportContent {
  const keep = <T extends ReportLine>(items: T[]) => items.filter(item => !taskIds.includes(item.taskId))
  return { ...content, done: keep(content.done), overdue: keep(content.overdue), upcoming: keep(content.upcoming), blocked: keep(content.blocked), created: keep(content.created) }
}

async function findReport(db: Db, workspaceId: string, reportId: string) {
  const [row] = await db
    .select({ ...getTableColumns(statusReports), projectKey: projects.key, projectName: projects.name })
    .from(statusReports)
    .innerJoin(projects, eq(projects.id, statusReports.projectId))
    .where(and(eq(statusReports.workspaceId, workspaceId), eq(statusReports.id, reportId)))
  return row ?? notFound()
}

/** Drafts are only visible to the admins of the project. */
async function requireOnReport(db: Db, actorId: string, workspaceId: string, reportId: string, minimum: Role) {
  const report = await findReport(db, workspaceId, reportId)
  const role = await getProjectRole(db, workspaceId, report.projectId, actorId)
  if (!role || (!report.publishedAt && !hasRole(role, 'admin'))) {
    notFound()
  }
  if (!hasRole(role, minimum)) {
    throw createError({ status: 403, message: `Requires role ${minimum} on this project` })
  }
  return { ...report, role }
}

function published(): never {
  throw createError({ status: 409, message: 'A published report cannot change' })
}

function requireDraft(report: { publishedAt: Date | null }) {
  if (report.publishedAt) {
    published()
  }
}

export async function listStatusReports(db: Db, actorId: string, workspaceId: string, projectId: string) {
  const role = await requireProjectRole(db, workspaceId, projectId, actorId, 'viewer')
  return db
    .select({ id: statusReports.id, periodStart: statusReports.periodStart, periodEnd: statusReports.periodEnd, weather: statusReports.weather, publishedAt: statusReports.publishedAt })
    .from(statusReports)
    .where(and(
      eq(statusReports.workspaceId, workspaceId),
      eq(statusReports.projectId, projectId),
      hasRole(role, 'admin') ? undefined : sql`${statusReports.publishedAt} is not null`
    ))
    .orderBy(sql`${statusReports.publishedAt} desc nulls first`, desc(statusReports.periodEnd))
}

/** A published report as it was frozen; a draft computed now, with the tasks left out still listed. */
export async function getStatusReport(db: Db, actorId: string, workspaceId: string, reportId: string) {
  const { content, role, ...report } = await requireOnReport(db, actorId, workspaceId, reportId, 'viewer')
  const project = { id: report.projectId, key: report.projectKey }
  const current = content ?? await computeReport(db, actorId, workspaceId, project, report)
  // The people an admin can send the published report to.
  const readerIds = report.publishedAt && hasRole(role, 'admin') ? await projectReaders(db, workspaceId, report.projectId) : []
  return { ...report, content: current, suggestedWeather: content ? null : suggestWeather(current.plans), readerIds }
}

export async function createStatusReport(db: Db, actorId: string, workspaceId: string, input: CreateStatusReportInput, now = new Date()) {
  await requireProjectRole(db, workspaceId, input.projectId, actorId, 'admin')
  const periodEnd = input.periodEnd ?? isoDay(now)
  const periodStart = input.periodStart ?? addDays(periodEnd, -6)
  checkPeriod(periodStart, periodEnd)
  const [[project], plans] = await Promise.all([
    db.select({ key: projects.key }).from(projects).where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, input.projectId))),
    openPlans(db, actorId, workspaceId, input.projectId)
  ])
  const weather = suggestWeather(plans)
  const id = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(statusReports)
      .values({ workspaceId, projectId: input.projectId, periodStart, periodEnd, weather, createdById: actorId })
      .returning({ id: statusReports.id })
    await logActivity(tx, { workspaceId, actorId, entityType: 'status_report', entityId: row!.id, action: 'created', data: { key: project!.key, periodStart, periodEnd } })
    return row!.id
  })
  return getStatusReport(db, actorId, workspaceId, id)
}

export async function updateStatusReport(db: Db, actorId: string, workspaceId: string, reportId: string, input: UpdateStatusReportInput) {
  const report = await requireOnReport(db, actorId, workspaceId, reportId, 'admin')
  requireDraft(report)
  checkPeriod(input.periodStart ?? report.periodStart, input.periodEnd ?? report.periodEnd)
  const values = { ...input, ...(input.excludedTaskIds ? { excludedTaskIds: [...new Set(input.excludedTaskIds)] } : {}) }
  await db.transaction(async (tx) => {
    const [row] = await tx
      .update(statusReports)
      .set({ ...values, updatedAt: new Date() })
      .where(and(eq(statusReports.workspaceId, workspaceId), eq(statusReports.id, reportId), isNull(statusReports.publishedAt)))
      .returning({ id: statusReports.id })
    if (!row) {
      published()
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'status_report', entityId: reportId, action: 'updated', data: { key: report.projectKey, fields: Object.keys(input) } })
  })
  return getStatusReport(db, actorId, workspaceId, reportId)
}

/** Members who can see the project, agents left out. */
async function projectReaders(db: Db, workspaceId: string, projectId: string) {
  const rows = await db
    .select({ userId: members.userId })
    .from(members)
    .innerJoin(users, eq(users.id, members.userId))
    .leftJoin(agents, eq(agents.userId, members.userId))
    .where(and(eq(members.workspaceId, workspaceId), isNull(users.disabledAt), isNull(agents.userId)))
  const roles = await Promise.all(rows.map(row => getProjectRole(db, workspaceId, projectId, row.userId)))
  return rows.filter((_, index) => roles[index]).map(row => row.userId)
}

/** Freezes the computed part without the tasks left out, and notifies the readers of the project. */
export async function publishStatusReport(db: Db, actorId: string, workspaceId: string, reportId: string, now = new Date()) {
  const report = await requireOnReport(db, actorId, workspaceId, reportId, 'admin')
  requireDraft(report)
  const content = withoutTasks(await computeReport(db, actorId, workspaceId, { id: report.projectId, key: report.projectKey }, report), report.excludedTaskIds)
  const readers = (await projectReaders(db, workspaceId, report.projectId)).filter(userId => userId !== actorId)
  await db.transaction(async (tx) => {
    const [row] = await tx
      .update(statusReports)
      .set({ content, publishedAt: now, publishedById: actorId, updatedAt: now })
      .where(and(eq(statusReports.workspaceId, workspaceId), eq(statusReports.id, reportId), isNull(statusReports.publishedAt)))
      .returning({ id: statusReports.id })
    if (!row) {
      published()
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'status_report', entityId: reportId, action: 'published', data: { key: report.projectKey, weather: report.weather } })
    if (readers.length) {
      await tx
        .insert(notifications)
        .values(readers.map(userId => ({ workspaceId, userId, projectId: report.projectId, statusReportId: reportId, kind: 'status_report' as const, key: `status_report:${reportId}` })))
        .onConflictDoNothing()
      await Promise.all(readers.map(userId => notifyUser(tx, workspaceId, userId)))
    }
  })
  return getStatusReport(db, actorId, workspaceId, reportId)
}

export async function deleteStatusReport(db: Db, actorId: string, workspaceId: string, reportId: string) {
  const report = await requireOnReport(db, actorId, workspaceId, reportId, 'admin')
  await db.transaction(async (tx) => {
    await tx.delete(statusReports).where(and(eq(statusReports.workspaceId, workspaceId), eq(statusReports.id, reportId)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'status_report', entityId: reportId, action: 'deleted', data: { key: report.projectKey, periodStart: report.periodStart, periodEnd: report.periodEnd } })
  })
}

const texts: Record<ReportLocale, {
  title: string
  weather: Record<ReportWeather, string>
  comment: string
  sections: Record<typeof reportSections[number] | 'plans', string>
  kinds: Record<ReportPlan['kind'], string>
  health: Record<NonNullable<ReportPlan['health']>, string>
  due: string
  blockedBy: string
  intake: string
  done: string
}> = {
  en: {
    title: 'Status report',
    weather: { sunny: '☀️ On track', cloudy: '⛅ To watch', stormy: '⛈️ In trouble' },
    comment: 'Comment',
    sections: { done: 'Done', overdue: 'Overdue', upcoming: 'Due in the next two weeks', blocked: 'Blocked', created: 'New requests', plans: 'Milestones and releases' },
    kinds: { milestone: 'Milestone', release: 'Release' },
    health: { on_track: 'on track', needs_attention: 'needs attention', at_risk: 'at risk' },
    due: 'due',
    blockedBy: 'blocked by',
    intake: 'from the intake inbox',
    done: 'done'
  },
  fr: {
    title: 'Point d\'avancement',
    weather: { sunny: '☀️ Ça va', cloudy: '⛅ À surveiller', stormy: '⛈️ En difficulté' },
    comment: 'Commentaire',
    sections: { done: 'Terminé', overdue: 'En retard', upcoming: 'Échéances des deux semaines à venir', blocked: 'Bloqué', created: 'Nouvelles demandes', plans: 'Jalons et releases' },
    kinds: { milestone: 'Jalon', release: 'Release' },
    health: { on_track: 'dans les temps', needs_attention: 'à surveiller', at_risk: 'en danger' },
    due: 'échéance',
    blockedBy: 'bloquée par',
    intake: 'depuis la boîte de tri',
    done: 'terminées'
  }
}

type Report = Awaited<ReturnType<typeof getStatusReport>>

/** The report as headed lists of plain lines, shared by the Markdown and HTML renderings. */
function outline(report: Report, locale: ReportLocale) {
  const say = texts[locale]
  const day = (value: string) => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(dayStart(value))
  const describe = (line: ReportLine & { blockedBy?: string[], fromIntake?: boolean }) => [
    `${line.ref} ${line.title}`,
    line.assignee && ` (${line.assignee})`,
    line.dueDate && `, ${say.due} ${day(line.dueDate)}`,
    line.blockedBy && `, ${say.blockedBy} ${line.blockedBy.join(', ')}`,
    line.fromIntake && `, ${say.intake}`
  ].filter(Boolean).join('')
  const plans = report.content.plans.map(plan => [
    `${say.kinds[plan.kind]} ${plan.name}: ${plan.done}/${plan.total} ${say.done}`,
    plan.health && `, ${say.health[plan.health]}`,
    plan.targetDate && `, ${day(plan.targetDate)}`
  ].filter(Boolean).join(''))
  return {
    title: `${say.title} · ${report.projectName}`,
    period: `${day(report.periodStart)} – ${day(report.periodEnd)}`,
    weather: say.weather[report.weather],
    comment: report.comment.trim() ? { title: say.comment, text: report.comment.trim() } : null,
    sections: [
      ...reportSections.map(section => ({ title: say.sections[section], items: report.content[section].map(describe) })),
      { title: say.sections.plans, items: plans }
    ].filter(section => section.items.length)
  }
}

function renderMarkdown(report: Report, locale: ReportLocale) {
  const { title, period, weather, comment, sections } = outline(report, locale)
  const markdown = [
    `# ${title}`,
    `${period} · ${weather}`,
    comment && `## ${comment.title}\n\n${comment.text}`,
    ...sections.map(section => `## ${section.title}\n\n${section.items.map(item => `- ${item}`).join('\n')}`)
  ].filter(Boolean).join('\n\n')
  return `${markdown}\n`
}

export async function statusReportMarkdown(db: Db, actorId: string, workspaceId: string, reportId: string, locale: ReportLocale) {
  const report = await getStatusReport(db, actorId, workspaceId, reportId)
  return { report, markdown: renderMarkdown(report, locale) }
}

function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** A plain HTML page, printable and fit for an email body. The comment stays as written, Markdown included. */
function renderHtml(report: Report, locale: ReportLocale, footer = '') {
  const { title, period, weather, comment, sections } = outline(report, locale)
  const body = [
    `<h1>${escapeHtml(title)}</h1>`,
    `<p>${escapeHtml(period)} · <strong>${escapeHtml(weather)}</strong></p>`,
    comment && `<h2>${escapeHtml(comment.title)}</h2><p style="white-space:pre-wrap">${escapeHtml(comment.text)}</p>`,
    ...sections.map(section => `<h2>${escapeHtml(section.title)}</h2><ul>${section.items.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`)
  ].filter(Boolean).join('\n')
  return `<!doctype html>
<html lang="${locale}">
<head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>body{font-family:system-ui,sans-serif;line-height:1.5;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#1f2937}h1{font-size:1.5rem}h2{font-size:1.1rem;margin-top:1.5rem}</style>
</head>
<body>
${body}${footer}
</body>
</html>
`
}

export async function statusReportHtml(db: Db, actorId: string, workspaceId: string, reportId: string, locale: ReportLocale) {
  const report = await getStatusReport(db, actorId, workspaceId, reportId)
  return { report, html: renderHtml(report, locale) }
}

type Mail = { to: string, subject: string, text: string, html: string }

/**
 * Emails a published report to members who can see the project and to typed addresses, with a link to the app,
 * where the recipient's own rights apply. Returns how many emails left.
 */
export async function sendStatusReport(db: Db, actorId: string, workspaceId: string, reportId: string, input: SendStatusReportInput, link: (report: { projectKey: string, id: string }) => string, send: (mail: Mail) => Promise<boolean>) {
  const { content, ...report } = await requireOnReport(db, actorId, workspaceId, reportId, 'admin')
  if (!content) {
    throw createError({ status: 409, message: 'Publish the report before sending it' })
  }
  const userIds = [...new Set(input.userIds)]
  const roles = await Promise.all(userIds.map(userId => getProjectRole(db, workspaceId, report.projectId, userId)))
  if (roles.some(role => !role)) {
    throw createError({ status: 400, message: 'A recipient has no access to this project' })
  }
  const rows = userIds.length ? await db.select({ email: users.email }).from(users).where(inArray(users.id, userIds)) : []
  const recipients = [...new Set([...rows.map(row => row.email), ...input.emails].map(email => email.toLowerCase()))]

  const frozen = { ...report, content, suggestedWeather: null, readerIds: [] }
  const url = link(report)
  const mail = {
    subject: outline(frozen, input.locale).title,
    text: `${renderMarkdown(frozen, input.locale)}\n${url}\n`,
    html: renderHtml(frozen, input.locale, `\n<p><a href="${escapeHtml(url)}">${escapeHtml(url)}</a></p>`)
  }
  let sent = 0
  for (const to of recipients) {
    const ok = await send({ to, ...mail }).catch(() => {
      console.error('[mail] status report email failed')
      return false
    })
    sent += ok ? 1 : 0
  }
  return { sent }
}

// System job: no actor, runs across workspaces.
/**
 * On Fridays from 8:00 UTC, reminds the lead of each project that asks for it, unless a report came out in the last six days
 * or the lead was already reminded today. Only a lead who can write the report (admin of the project) is reminded.
 */
export async function remindStatusReports(db: Db, now = new Date()) {
  if (now.getUTCDay() !== 5 || now.getUTCHours() < 8) {
    return 0
  }
  const since = new Date(now.getTime() - 6 * DAY)
  const key = sql<string>`'status_report_due:' || ${projects.id} || ':' || ${isoDay(now)}`
  const recent = db
    .select({ id: statusReports.id })
    .from(statusReports)
    .where(and(eq(statusReports.projectId, projects.id), gte(statusReports.publishedAt, since)))
  const reminded = db
    .select({ id: notifications.id })
    .from(notifications)
    .where(and(eq(notifications.userId, projects.leadId), eq(notifications.key, key)))
  const due = await db
    .select({ workspaceId: projects.workspaceId, projectId: projects.id, leadId: projects.leadId, key })
    .from(projects)
    .innerJoin(members, and(eq(members.workspaceId, projects.workspaceId), eq(members.userId, projects.leadId)))
    .where(and(eq(projects.reportReminder, true), isNull(projects.archivedAt), notExists(recent), notExists(reminded)))
  let sent = 0
  for (const project of due) {
    const role = await getProjectRole(db, project.workspaceId, project.projectId, project.leadId!)
    if (!role || !hasRole(role, 'admin')) {
      continue
    }
    await db.transaction(async (tx) => {
      const created = await tx
        .insert(notifications)
        .values({ workspaceId: project.workspaceId, userId: project.leadId!, projectId: project.projectId, kind: 'status_report_due', key: project.key })
        .onConflictDoNothing()
        .returning({ id: notifications.id })
      if (created.length) {
        sent++
        await notifyUser(tx, project.workspaceId, project.leadId!)
      }
    })
  }
  return sent
}
