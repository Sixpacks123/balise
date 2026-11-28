import { and, asc, eq, isNull, type SQL } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import { hasModule, type ProjectKind, type ProjectModule } from '#shared/schemas/projects'
import type { Db } from '../db'
import { gitlabLinks, projects } from '../db/schema'
import { requireReader, requireRole, type ProjectScope } from './access'
import { logActivity } from './activity'

const columns = {
  id: projects.id,
  key: projects.key,
  name: projects.name,
  description: projects.description,
  kind: projects.kind,
  archivedAt: projects.archivedAt,
  createdAt: projects.createdAt
}

export type Project = { [K in keyof typeof columns]: typeof projects.$inferSelect[K] }

export async function listProjects(db: Db, actorId: string, workspaceId: string, options: { includeArchived?: boolean } = {}) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  return db
    .select(columns)
    .from(projects)
    .where(and(eq(projects.workspaceId, workspaceId), visible(projects.id), options.includeArchived ? undefined : isNull(projects.archivedAt)))
    .orderBy(asc(projects.name))
}

async function findProject(db: Db, workspaceId: string, where: SQL, visible?: ProjectScope) {
  const [project] = await db.select(columns).from(projects).where(and(eq(projects.workspaceId, workspaceId), visible?.(projects.id), where))
  if (!project) {
    throw createError({ status: 404, message: 'Project not found' })
  }
  return project
}

export async function getProject(db: Db, actorId: string, workspaceId: string, projectId: string) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  return findProject(db, workspaceId, eq(projects.id, projectId), visible)
}

export async function getProjectByKey(db: Db, actorId: string, workspaceId: string, key: string) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  return findProject(db, workspaceId, eq(projects.key, key.toUpperCase()), visible)
}

export async function createProject(db: Db, actorId: string, workspaceId: string, input: { key: string, name: string, description: string, kind?: ProjectKind }) {
  await requireRole(db, workspaceId, actorId, 'admin')
  const project = await db.transaction(async (tx) => {
    const [row] = await tx.insert(projects).values({ workspaceId, ...input }).onConflictDoNothing().returning(columns)
    if (row) {
      await logActivity(tx, { workspaceId, actorId, entityType: 'project', entityId: row.id, action: 'created', data: { key: row.key, name: row.name } })
    }
    return row
  })
  if (!project) {
    throw createError({ status: 409, message: `A project with key ${input.key} already exists` })
  }
  return project
}

export async function updateProject(db: Db, actorId: string, workspaceId: string, projectId: string, input: { name?: string, description?: string, kind?: ProjectKind, archived?: boolean }) {
  await requireRole(db, workspaceId, actorId, 'admin')
  if (input.kind && !hasModule({ kind: input.kind }, 'gitlab')) {
    const [link] = await db.select({ id: gitlabLinks.id }).from(gitlabLinks).where(and(eq(gitlabLinks.workspaceId, workspaceId), eq(gitlabLinks.projectId, projectId)))
    if (link) {
      throw createError({ status: 409, message: 'Unlink GitLab before making this a general project' })
    }
  }
  const { archived, ...fields } = input
  const values = { ...fields, ...(archived === undefined ? {} : { archivedAt: archived ? new Date() : null }) }
  if (!Object.keys(values).length) {
    return findProject(db, workspaceId, eq(projects.id, projectId))
  }
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(projects)
      .set(values)
      .where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, projectId)))
      .returning(columns)
    if (!row) {
      throw createError({ status: 404, message: 'Project not found' })
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'project', entityId: row.id, action: 'updated', data: { key: row.key, fields: Object.keys(input) } })
    return row
  })
}

const moduleNames: Record<ProjectModule, string> = { cycles: 'Cycles are', gitlab: 'GitLab is', releases: 'Releases are' }

/** Refuses a write to a module that the kind of the project turns off. Data already there stays. */
export async function requireModule(db: Db, workspaceId: string, projectId: string, module: ProjectModule) {
  const [project] = await db.select({ kind: projects.kind }).from(projects).where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, projectId)))
  if (!project) {
    throw createError({ status: 404, message: 'Project not found' })
  }
  if (!hasModule(project, module)) {
    throw createError({ status: 400, message: `${moduleNames[module]} turned off for this general project` })
  }
}
