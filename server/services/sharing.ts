import { timingSafeEqual } from 'node:crypto'
import { and, asc, desc, eq, gt, inArray, isNull, ne, or } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import { hasModule } from '#shared/schemas/projects'
import { publicShareSchema, type CreateShareLinkInput } from '#shared/schemas/sharing'
import type { Db } from '../db'
import { milestones, projects, releases, shareLinks, taskReleases, tasks, users } from '../db/schema'
import { requireRole } from './access'
import { logActivity } from './activity'
import { generateToken, hashToken } from './secrets'

const DAY = 86_400_000

const linkColumns = {
  id: shareLinks.id,
  projectId: shareLinks.projectId,
  projectKey: projects.key,
  projectName: projects.name,
  releaseId: shareLinks.releaseId,
  releaseName: releases.name,
  showNotes: shareLinks.showNotes,
  passwordHash: shareLinks.passwordHash,
  expiresAt: shareLinks.expiresAt,
  createdByName: users.name,
  createdAt: shareLinks.createdAt
}

function selectLinks(db: Db, workspaceId: string) {
  return db
    .select(linkColumns)
    .from(shareLinks)
    .innerJoin(projects, and(eq(projects.id, shareLinks.projectId), eq(projects.workspaceId, workspaceId)))
    .leftJoin(releases, and(eq(releases.id, shareLinks.releaseId), eq(releases.workspaceId, workspaceId)))
    .leftJoin(users, eq(users.id, shareLinks.createdById))
    .$dynamic()
}

type LinkRow = Awaited<ReturnType<ReturnType<typeof selectLinks>['execute']>>[number]

function toLink({ passwordHash, ...row }: LinkRow) {
  return { ...row, hasPassword: passwordHash !== null }
}

/** `projectId` lets the activity feed hide the entry from those who cannot see the project. */
function subject(link: { projectId: string, projectKey: string, releaseName: string | null }) {
  return { projectId: link.projectId, project: link.projectKey, release: link.releaseName }
}

/** The public links still working, for the admins. */
export async function listShareLinks(db: Db, actorId: string, workspaceId: string) {
  await requireRole(db, workspaceId, actorId, 'admin')
  const rows = await selectLinks(db, workspaceId)
    .where(and(eq(shareLinks.workspaceId, workspaceId), or(isNull(shareLinks.expiresAt), gt(shareLinks.expiresAt, new Date()))))
    .orderBy(desc(shareLinks.createdAt))
  return rows.map(toLink)
}

async function findLink(db: Db, workspaceId: string, linkId: string) {
  const [row] = await selectLinks(db, workspaceId).where(and(eq(shareLinks.workspaceId, workspaceId), eq(shareLinks.id, linkId)))
  if (!row) {
    throw createError({ status: 404, message: 'Link not found' })
  }
  return toLink(row)
}

function newSecret() {
  const secret = generateToken()
  return { secret, secretHash: hashToken(secret) }
}

/** The password comes hashed by the route, which holds the hashing settings. */
export async function createShareLink(db: Db, actorId: string, workspaceId: string, input: Omit<CreateShareLinkInput, 'password'> & { passwordHash: string | null }) {
  await requireRole(db, workspaceId, actorId, 'admin')
  const [project] = await db.select({ key: projects.key }).from(projects).where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, input.projectId)))
  if (!project) {
    throw createError({ status: 404, message: 'Project not found' })
  }
  const [release] = input.releaseId
    ? await db.select({ name: releases.name }).from(releases)
        .where(and(eq(releases.workspaceId, workspaceId), eq(releases.projectId, input.projectId), eq(releases.id, input.releaseId)))
    : [{ name: null }]
  if (!release) {
    throw createError({ status: 404, message: 'Release not found' })
  }
  const { secret, secretHash } = newSecret()
  const id = await db.transaction(async (tx) => {
    const [row] = await tx.insert(shareLinks).values({
      workspaceId,
      projectId: input.projectId,
      releaseId: input.releaseId,
      secretHash,
      passwordHash: input.passwordHash,
      showNotes: input.showNotes,
      expiresAt: input.expiresInDays ? new Date(Date.now() + input.expiresInDays * DAY) : null,
      createdById: actorId
    }).returning({ id: shareLinks.id })
    await logActivity(tx, { workspaceId, actorId, entityType: 'share_link', entityId: row!.id, action: 'created', data: subject({ projectId: input.projectId, projectKey: project.key, releaseName: release.name }) })
    return row!.id
  })
  return { link: await findLink(db, workspaceId, id), token: `${id}.${secret}` }
}

/** A new secret: the previous URL stops working at once, the options stay. An expired link is gone for the admins too. */
export async function renewShareLink(db: Db, actorId: string, workspaceId: string, linkId: string) {
  await requireRole(db, workspaceId, actorId, 'admin')
  const link = await findLink(db, workspaceId, linkId)
  if (link.expiresAt && link.expiresAt.getTime() <= Date.now()) {
    throw createError({ status: 404, message: 'Link not found' })
  }
  const { secret, secretHash } = newSecret()
  await db.transaction(async (tx) => {
    await tx.update(shareLinks).set({ secretHash }).where(and(eq(shareLinks.workspaceId, workspaceId), eq(shareLinks.id, linkId)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'share_link', entityId: linkId, action: 'renewed', data: subject(link) })
  })
  return { link, token: `${linkId}.${secret}` }
}

export async function revokeShareLink(db: Db, actorId: string, workspaceId: string, linkId: string) {
  await requireRole(db, workspaceId, actorId, 'admin')
  const link = await findLink(db, workspaceId, linkId)
  await db.transaction(async (tx) => {
    await tx.delete(shareLinks).where(and(eq(shareLinks.workspaceId, workspaceId), eq(shareLinks.id, linkId)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'share_link', entityId: linkId, action: 'revoked', data: subject(link) })
  })
  return link
}

function sameHash(a: string, b: string) {
  const left = Buffer.from(a, 'hex')
  const right = Buffer.from(b, 'hex')
  return left.length === right.length && timingSafeEqual(left, right)
}

type CheckPassword = (passwordHash: string, password: string) => Promise<boolean>

/**
 * Finds the link of a public URL. The row is found by its id, then the secret is compared in constant time.
 * An unknown link, a wrong secret and a revoked link all answer the same 404.
 */
async function openLink(db: Db, token: { id: string, secret: string }, password: string | undefined, checkPassword: CheckPassword) {
  const [link] = await db.select().from(shareLinks).where(eq(shareLinks.id, token.id))
  if (!link || !sameHash(link.secretHash, hashToken(token.secret))) {
    throw createError({ status: 404, message: 'Link not found' })
  }
  if (link.expiresAt && link.expiresAt.getTime() <= Date.now()) {
    throw createError({ status: 410, message: 'This link has expired' })
  }
  if (link.passwordHash) {
    if (!password) {
      throw createError({ status: 401, message: 'Password required' })
    }
    if (!(await checkPassword(link.passwordHash, password))) {
      throw createError({ status: 401, message: 'Wrong password' })
    }
  }
  return link
}

async function tasksBy(db: Db, workspaceId: string, projectId: string, milestoneIds: string[], releaseIds: string[]) {
  const visible = and(eq(tasks.workspaceId, workspaceId), eq(tasks.projectId, projectId), ne(tasks.status, 'canceled'))
  const [byMilestone, byRelease] = await Promise.all([
    milestoneIds.length
      ? db.select({ groupId: tasks.milestoneId, title: tasks.title, status: tasks.status }).from(tasks)
          .where(and(visible, inArray(tasks.milestoneId, milestoneIds))).orderBy(asc(tasks.number))
      : [],
    releaseIds.length
      ? db.select({ groupId: taskReleases.releaseId, title: tasks.title, status: tasks.status }).from(taskReleases)
          .innerJoin(tasks, eq(tasks.id, taskReleases.taskId))
          .where(and(eq(taskReleases.workspaceId, workspaceId), visible, inArray(taskReleases.releaseId, releaseIds))).orderBy(asc(tasks.number))
      : []
  ])
  const groups = new Map<string, { title: string, status: typeof tasks.$inferSelect.status }[]>()
  for (const { groupId, ...task } of [...byMilestone, ...byRelease]) {
    groups.set(groupId!, [...(groups.get(groupId!) ?? []), task])
  }
  return (id: string) => {
    const list = groups.get(id) ?? []
    return { tasks: list, progress: { total: list.length, done: list.filter(task => task.status === 'done').length } }
  }
}

/**
 * What the public page shows. Read without an account: the link alone gives access, to its project only.
 * The dedicated output schema keeps the allowed fields and drops everything else.
 */
export async function getSharedView(db: Db, token: { id: string, secret: string }, password: string | undefined, checkPassword: CheckPassword) {
  const link = await openLink(db, token, password, checkPassword)
  const { workspaceId, projectId, releaseId } = link
  const [project] = await db.select({ name: projects.name, kind: projects.kind }).from(projects).where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, projectId)))
  const milestoneRows = releaseId
    ? []
    : await db.select({ id: milestones.id, name: milestones.name, targetDate: milestones.targetDate, closedAt: milestones.closedAt }).from(milestones)
        .where(and(eq(milestones.workspaceId, workspaceId), eq(milestones.projectId, projectId))).orderBy(asc(milestones.targetDate), asc(milestones.name))
  const releaseRows = releaseId || hasModule(project!, 'releases')
    ? await db.select({ id: releases.id, name: releases.name, targetDate: releases.targetDate, releasedAt: releases.releasedAt, notes: releases.notes }).from(releases)
        .where(and(eq(releases.workspaceId, workspaceId), eq(releases.projectId, projectId), releaseId ? eq(releases.id, releaseId) : undefined))
        .orderBy(asc(releases.targetDate), asc(releases.name))
    : []
  const of = await tasksBy(db, workspaceId, projectId, milestoneRows.map(row => row.id), releaseRows.map(row => row.id))
  return publicShareSchema.parse({
    kind: releaseId ? 'release' : 'roadmap',
    projectName: project!.name,
    milestones: milestoneRows.map(row => ({ ...row, closed: row.closedAt !== null, ...of(row.id) })),
    releases: releaseRows.map(row => ({ ...row, notes: link.showNotes && row.notes ? row.notes : null, ...of(row.id) }))
  })
}
