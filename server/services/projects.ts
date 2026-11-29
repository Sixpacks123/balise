import { and, asc, eq, inArray, isNull, type SQL } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import { hasModule, type ProjectKind, type ProjectModule, type projectRoles, type UpdateProjectInput } from '#shared/schemas/projects'
import type { Db } from '../db'
import { gitlabLinks, labels, projectMembers, projects, users } from '../db/schema'
import { getMemberRole, hasRole, requireProjectRole, requireReader, requireRole, type ProjectScope } from './access'
import { logActivity } from './activity'
import { applyProjectTemplate, findProjectTemplate } from './templates'

const columns = {
  id: projects.id,
  key: projects.key,
  name: projects.name,
  description: projects.description,
  kind: projects.kind,
  isPrivate: projects.isPrivate,
  leadId: projects.leadId,
  releaseNoteSections: projects.releaseNoteSections,
  archivedAt: projects.archivedAt,
  createdAt: projects.createdAt
}

export type Project = { [K in keyof typeof columns]: typeof projects.$inferSelect[K] }

export async function listProjects(db: Db, actorId: string, workspaceId: string, options: { includeArchived?: boolean } = {}) {
  const { role, visible } = await requireReader(db, workspaceId, actorId)
  const rows = await db
    .select({ ...columns, projectRole: projectMembers.role })
    .from(projects)
    .leftJoin(projectMembers, and(eq(projectMembers.projectId, projects.id), eq(projectMembers.userId, actorId)))
    .where(and(eq(projects.workspaceId, workspaceId), visible(projects.id), options.includeArchived ? undefined : isNull(projects.archivedAt)))
    .orderBy(asc(projects.name))
  return rows.map(({ projectRole, ...project }) => ({ ...project, role: role === 'guest' || hasRole(role, 'admin') ? role : projectRole ?? role }))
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

/** templateId: the project starts with the milestones and tasks of that template. */
export async function createProject(db: Db, actorId: string, workspaceId: string, input: { key: string, name: string, description: string, kind?: ProjectKind, templateId?: string }) {
  await requireRole(db, workspaceId, actorId, 'admin')
  const { templateId, ...fields } = input
  const template = templateId ? await findProjectTemplate(db, workspaceId, templateId) : null
  const project = await db.transaction(async (tx) => {
    const [row] = await tx.insert(projects).values({ workspaceId, ...fields }).onConflictDoNothing().returning(columns)
    if (row) {
      await logActivity(tx, { workspaceId, actorId, entityType: 'project', entityId: row.id, action: 'created', data: { key: row.key, name: row.name, ...(template && { template: template.name }) } })
      if (template) {
        await applyProjectTemplate(tx, actorId, workspaceId, row.id, template.content)
      }
    }
    return row
  })
  if (!project) {
    throw createError({ status: 409, message: `A project with key ${input.key} already exists` })
  }
  return project
}

export async function updateProject(db: Db, actorId: string, workspaceId: string, projectId: string, input: UpdateProjectInput) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'admin')
  const labelIds = [...new Set(input.releaseNoteSections?.map(section => section.labelId) ?? [])]
  if (labelIds.length) {
    const found = await db.select({ id: labels.id }).from(labels).where(and(eq(labels.workspaceId, workspaceId), inArray(labels.id, labelIds)))
    if (found.length !== labelIds.length) {
      throw createError({ status: 400, message: 'Unknown label in release note sections' })
    }
  }
  if (input.leadId && !await getMemberRole(db, workspaceId, input.leadId)) {
    throw createError({ status: 400, message: 'The project lead must be a member of the workspace' })
  }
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

export async function listProjectMembers(db: Db, actorId: string, workspaceId: string, projectId: string) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'viewer')
  return db
    .select({ userId: users.id, name: users.name, email: users.email, role: projectMembers.role })
    .from(projectMembers)
    .innerJoin(users, eq(users.id, projectMembers.userId))
    .where(and(eq(projectMembers.workspaceId, workspaceId), eq(projectMembers.projectId, projectId)))
    .orderBy(asc(users.name))
}

/** Project role of a workspace member or viewer: it replaces their workspace role on this project. */
export async function setProjectMember(db: Db, actorId: string, workspaceId: string, projectId: string, userId: string, role: typeof projectRoles[number]) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'admin')
  const workspaceRole = await getMemberRole(db, workspaceId, userId)
  if (!workspaceRole) {
    throw createError({ status: 404, message: 'Member not found' })
  }
  if (workspaceRole !== 'member' && workspaceRole !== 'viewer') {
    throw createError({ status: 400, message: `A workspace ${workspaceRole} cannot have a project role` })
  }
  await db.transaction(async (tx) => {
    const [project] = await tx.select({ key: projects.key }).from(projects).where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, projectId)))
    await tx
      .insert(projectMembers)
      .values({ workspaceId, projectId, userId, role })
      .onConflictDoUpdate({ target: [projectMembers.projectId, projectMembers.userId], set: { role } })
    await logActivity(tx, { workspaceId, actorId, entityType: 'project', entityId: projectId, action: 'updated', data: { key: project!.key, fields: ['members'], userId, role } })
  })
  return listProjectMembers(db, actorId, workspaceId, projectId)
}

export async function removeProjectMember(db: Db, actorId: string, workspaceId: string, projectId: string, userId: string) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'admin')
  await db.transaction(async (tx) => {
    const [row] = await tx
      .delete(projectMembers)
      .where(and(eq(projectMembers.workspaceId, workspaceId), eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)))
      .returning({ userId: projectMembers.userId })
    if (!row) {
      throw createError({ status: 404, message: 'Member not found' })
    }
    const [project] = await tx.select({ key: projects.key }).from(projects).where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, projectId)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'project', entityId: projectId, action: 'updated', data: { key: project!.key, fields: ['members'], userId } })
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
