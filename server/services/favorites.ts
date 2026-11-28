import { randomUUID } from 'node:crypto'
import { and, asc, desc, eq, inArray, max, notInArray } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { AddFavoriteInput, FavoriteKind, RecordRecentInput } from '#shared/schemas/favorites'
import type { Db } from '../db'
import { favorites, projects, recentItems, savedFilters, tasks } from '../db/schema'
import { requireReader, type ProjectScope } from './access'
import { publishEvent } from './activity'

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

const RECENT_LIMIT = 10

export type ShortcutTarget = { title: string, projectKey: string, ref: string | null }

// Personal data: no activity log, the event only tells the owner's other tabs to refresh.
function notifyOwner(tx: Db | Tx, workspaceId: string, userId: string, action: string) {
  return publishEvent(tx, workspaceId, { id: randomUUID(), entityType: 'favorite', entityId: userId, action, actorId: userId, createdAt: new Date() })
}

/**
 * Titles of the items the actor can still see. A deleted or hidden item is left out,
 * so a shortcut never leaks the title of something the actor lost access to.
 */
async function resolve(db: Db, workspaceId: string, actorId: string, visible: ProjectScope, items: { kind: FavoriteKind, itemId: string }[]) {
  const ids = (kind: FavoriteKind) => items.filter(item => item.kind === kind).map(item => item.itemId)
  const [projectIds, taskIds, filterIds] = [ids('project'), ids('task'), ids('saved_filter')]
  const [projectRows, taskRows, filterRows] = await Promise.all([
    projectIds.length
      ? db.select({ id: projects.id, title: projects.name, projectKey: projects.key }).from(projects)
          .where(and(eq(projects.workspaceId, workspaceId), inArray(projects.id, projectIds), visible(projects.id)))
      : [],
    taskIds.length
      ? db.select({ id: tasks.id, title: tasks.title, projectKey: projects.key, number: tasks.number }).from(tasks)
          .innerJoin(projects, eq(projects.id, tasks.projectId))
          .where(and(eq(tasks.workspaceId, workspaceId), inArray(tasks.id, taskIds), visible(tasks.projectId)))
      : [],
    filterIds.length
      ? db.select({ id: savedFilters.id, title: savedFilters.name, projectKey: projects.key }).from(savedFilters)
          .innerJoin(projects, eq(projects.id, savedFilters.projectId))
          .where(and(eq(savedFilters.workspaceId, workspaceId), eq(savedFilters.userId, actorId), inArray(savedFilters.id, filterIds), visible(savedFilters.projectId)))
      : []
  ])
  const targets = new Map<string, ShortcutTarget>()
  for (const row of projectRows) targets.set(`project:${row.id}`, { title: row.title, projectKey: row.projectKey, ref: null })
  for (const row of taskRows) targets.set(`task:${row.id}`, { title: row.title, projectKey: row.projectKey, ref: `${row.projectKey}-${row.number}` })
  for (const row of filterRows) targets.set(`saved_filter:${row.id}`, { title: row.title, projectKey: row.projectKey, ref: null })
  return targets
}

function own(workspaceId: string, userId: string) {
  return and(eq(favorites.workspaceId, workspaceId), eq(favorites.userId, userId))
}

export async function listFavorites(db: Db, actorId: string, workspaceId: string) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  const rows = await db.select({ id: favorites.id, kind: favorites.kind, itemId: favorites.itemId })
    .from(favorites).where(own(workspaceId, actorId)).orderBy(asc(favorites.position), asc(favorites.createdAt))
  const targets = await resolve(db, workspaceId, actorId, visible, rows)
  return rows.flatMap((row) => {
    const target = targets.get(`${row.kind}:${row.itemId}`)
    return target ? [{ ...row, ...target }] : []
  })
}

export async function addFavorite(db: Db, actorId: string, workspaceId: string, input: AddFavoriteInput) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  if (!(await resolve(db, workspaceId, actorId, visible, [input])).size) {
    throw createError({ status: 404, message: 'Not found' })
  }
  return db.transaction(async (tx) => {
    const [last] = await tx.select({ position: max(favorites.position) }).from(favorites).where(own(workspaceId, actorId))
    await tx.insert(favorites)
      .values({ workspaceId, userId: actorId, ...input, position: (last?.position ?? -1) + 1 })
      .onConflictDoNothing()
    await notifyOwner(tx, workspaceId, actorId, 'created')
  })
}

export async function removeFavorite(db: Db, actorId: string, workspaceId: string, favoriteId: string) {
  await requireReader(db, workspaceId, actorId)
  await db.transaction(async (tx) => {
    const [row] = await tx.delete(favorites).where(and(own(workspaceId, actorId), eq(favorites.id, favoriteId))).returning({ id: favorites.id })
    if (!row) {
      throw createError({ status: 404, message: 'Favorite not found' })
    }
    await notifyOwner(tx, workspaceId, actorId, 'deleted')
  })
}

/** Ids in their new order. Favorites left out keep their place after the given ones. */
export async function reorderFavorites(db: Db, actorId: string, workspaceId: string, ids: string[]) {
  await requireReader(db, workspaceId, actorId)
  await db.transaction(async (tx) => {
    const rows = await tx.select({ id: favorites.id }).from(favorites).where(own(workspaceId, actorId)).orderBy(asc(favorites.position), asc(favorites.createdAt))
    const known = new Set(rows.map(row => row.id))
    const order = [...new Set(ids.filter(id => known.has(id))), ...rows.map(row => row.id).filter(id => !ids.includes(id))]
    for (const [position, id] of order.entries()) {
      await tx.update(favorites).set({ position }).where(and(own(workspaceId, actorId), eq(favorites.id, id)))
    }
    await notifyOwner(tx, workspaceId, actorId, 'updated')
  })
}

/** Keeps the last items the actor opened, to follow them from one device to another. */
export async function recordRecent(db: Db, actorId: string, workspaceId: string, input: RecordRecentInput) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  if (!(await resolve(db, workspaceId, actorId, visible, [input])).size) {
    throw createError({ status: 404, message: 'Not found' })
  }
  const mine = and(eq(recentItems.workspaceId, workspaceId), eq(recentItems.userId, actorId))
  await db.transaction(async (tx) => {
    const viewedAt = new Date()
    await tx.insert(recentItems).values({ workspaceId, userId: actorId, ...input, viewedAt })
      .onConflictDoUpdate({ target: [recentItems.workspaceId, recentItems.userId, recentItems.kind, recentItems.itemId], set: { viewedAt } })
    const kept = await tx.select({ itemId: recentItems.itemId }).from(recentItems).where(mine).orderBy(desc(recentItems.viewedAt)).limit(RECENT_LIMIT)
    await tx.delete(recentItems).where(and(mine, notInArray(recentItems.itemId, kept.map(row => row.itemId))))
  })
}

export async function listRecents(db: Db, actorId: string, workspaceId: string) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  const rows = await db.select({ kind: recentItems.kind, itemId: recentItems.itemId, viewedAt: recentItems.viewedAt })
    .from(recentItems)
    .where(and(eq(recentItems.workspaceId, workspaceId), eq(recentItems.userId, actorId)))
    .orderBy(desc(recentItems.viewedAt))
    .limit(RECENT_LIMIT)
  const targets = await resolve(db, workspaceId, actorId, visible, rows)
  return rows.flatMap((row) => {
    const target = targets.get(`${row.kind}:${row.itemId}`)
    return target ? [{ ...row, ...target }] : []
  })
}
