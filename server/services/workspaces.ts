import { randomBytes } from 'node:crypto'
import { asc, eq } from 'drizzle-orm'
import type { Db } from '../db'
import { members, workspaces } from '../db/schema'
import { logActivity } from './activity'

function slugify(name: string) {
  const base = name.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return `${base || 'workspace'}-${randomBytes(3).toString('hex')}`
}

export async function listWorkspacesForUser(db: Db, userId: string) {
  return db
    .select({ id: workspaces.id, name: workspaces.name, slug: workspaces.slug, role: members.role })
    .from(members)
    .innerJoin(workspaces, eq(workspaces.id, members.workspaceId))
    .where(eq(members.userId, userId))
    .orderBy(asc(workspaces.name))
}

export async function createWorkspace(db: Db, userId: string, input: { name: string }) {
  return db.transaction(async (tx) => {
    const [workspace] = await tx.insert(workspaces).values({ name: input.name, slug: slugify(input.name) }).returning()
    await tx.insert(members).values({ workspaceId: workspace!.id, userId, role: 'owner' })
    await logActivity(tx, { workspaceId: workspace!.id, actorId: userId, entityType: 'workspace', entityId: workspace!.id, action: 'created', data: { name: input.name } })
    return { id: workspace!.id, name: workspace!.name, slug: workspace!.slug, role: 'owner' as const }
  })
}
