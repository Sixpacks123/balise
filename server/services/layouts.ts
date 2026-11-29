import { and, eq, isNull } from 'drizzle-orm'
import { emptyTableLayout, type TableLayout } from '#shared/schemas/layouts'
import type { Db } from '../db'
import { tableLayouts } from '../db/schema'
import { requireProjectRole, requireReader } from './access'
import { publishPersonalEvent } from './activity'

async function requireTable(db: Db, actorId: string, workspaceId: string, projectId: string | null) {
  if (projectId) {
    await requireProjectRole(db, workspaceId, projectId, actorId, 'viewer')
  } else {
    await requireReader(db, workspaceId, actorId)
  }
}

function own(workspaceId: string, actorId: string, projectId: string | null) {
  return and(
    eq(tableLayouts.workspaceId, workspaceId),
    eq(tableLayouts.userId, actorId),
    projectId ? eq(tableLayouts.projectId, projectId) : isNull(tableLayouts.projectId)
  )
}

/** The actor's layout of a task table, or the default one. */
export async function getTableLayout(db: Db, actorId: string, workspaceId: string, projectId: string | null): Promise<TableLayout> {
  await requireTable(db, actorId, workspaceId, projectId)
  const [row] = await db.select({ layout: tableLayouts.layout }).from(tableLayouts).where(own(workspaceId, actorId, projectId))
  return row?.layout ?? emptyTableLayout()
}

export async function saveTableLayout(db: Db, actorId: string, workspaceId: string, projectId: string | null, layout: TableLayout) {
  await requireTable(db, actorId, workspaceId, projectId)
  await db.transaction(async (tx) => {
    await tx
      .insert(tableLayouts)
      .values({ workspaceId, userId: actorId, projectId, layout })
      .onConflictDoUpdate({ target: [tableLayouts.workspaceId, tableLayouts.userId, tableLayouts.projectId], set: { layout, updatedAt: new Date() } })
    await publishPersonalEvent(tx, workspaceId, 'table_layout', actorId, 'updated')
  })
  return layout
}
