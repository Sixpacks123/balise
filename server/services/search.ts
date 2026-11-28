import { and, asc, desc, eq, ilike, isNull, ne, or, sql } from 'drizzle-orm'
import type { SearchQuery } from '#shared/schemas/search'
import { taskRefPattern } from '#shared/schemas/tasks'
import type { Db } from '../db'
import { members, milestones, projects, tasks, users } from '../db/schema'
import { requireReader } from './access'

// Same expression as the `tasks_search_idx` index, so that PostgreSQL can use it.
const taskDocument = sql`to_tsvector('simple', ${tasks.title} || ' ' || ${tasks.description})`

/** Every word of the query, as a prefix: `fix log` finds "Fix login". */
function prefixQuery(q: string) {
  const words = q.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.slice(0, 10) ?? []
  return words.length ? words.map(word => `${word}:*`).join(' & ') : null
}

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, '\\$&')
}

export async function search(db: Db, actorId: string, workspaceId: string, query: SearchQuery) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  const like = `%${escapeLike(query.q)}%`
  const words = prefixQuery(query.q)
  const ref = taskRefPattern.exec(query.q.toUpperCase())
  const tsquery = sql`to_tsquery('simple', ${words ?? ''})`
  const refMatch = ref ? and(eq(projects.key, ref[1]!), eq(tasks.number, Number(ref[2]))) : undefined

  const [taskRows, projectRows, milestoneRows, memberRows] = await Promise.all([
    words || refMatch
      ? db
          .select({ id: tasks.id, projectKey: projects.key, number: tasks.number, title: tasks.title, status: tasks.status })
          .from(tasks)
          .innerJoin(projects, and(eq(projects.id, tasks.projectId), eq(projects.workspaceId, workspaceId)))
          .where(and(
            eq(tasks.workspaceId, workspaceId),
            isNull(projects.archivedAt),
            visible(tasks.projectId),
            or(refMatch, words ? sql`${taskDocument} @@ ${tsquery}` : undefined)
          ))
          .orderBy(...[
            ...refMatch ? [desc(refMatch)] : [],
            ...words ? [desc(sql`ts_rank(${taskDocument}, ${tsquery})`)] : [],
            desc(tasks.updatedAt)
          ])
          .limit(query.limit)
      : [],
    db
      .select({ id: projects.id, key: projects.key, name: projects.name })
      .from(projects)
      .where(and(eq(projects.workspaceId, workspaceId), isNull(projects.archivedAt), visible(projects.id), or(ilike(projects.name, like), ilike(projects.key, like))))
      .orderBy(asc(projects.name))
      .limit(query.limit),
    db
      .select({ id: milestones.id, name: milestones.name, projectKey: projects.key, targetDate: milestones.targetDate })
      .from(milestones)
      .innerJoin(projects, and(eq(projects.id, milestones.projectId), eq(projects.workspaceId, workspaceId)))
      .where(and(eq(milestones.workspaceId, workspaceId), isNull(projects.archivedAt), visible(milestones.projectId), ilike(milestones.name, like)))
      .orderBy(asc(milestones.name))
      .limit(query.limit),
    db
      .select({ userId: users.id, name: users.name, email: users.email })
      .from(members)
      .innerJoin(users, eq(users.id, members.userId))
      .where(and(eq(members.workspaceId, workspaceId), or(ilike(users.name, like), ilike(users.email, like))))
      .orderBy(asc(users.name))
      .limit(query.limit)
  ])

  return {
    tasks: taskRows.map(({ projectKey, number, ...row }) => ({ ...row, ref: `${projectKey}-${number}`, projectKey })),
    projects: projectRows,
    milestones: milestoneRows,
    members: memberRows
  }
}

/** Open or finished tasks whose title or description shares words with the given title: possible duplicates. */
export async function findSimilarTasks(db: Db, actorId: string, workspaceId: string, title: string, limit = 5) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  const words = [...new Set(title.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [])].slice(0, 10)
  if (!words.length) {
    return []
  }
  const tsquery = sql`to_tsquery('simple', ${words.map(word => `${word}:*`).join(' | ')})`
  const rows = await db
    .select({ id: tasks.id, projectKey: projects.key, number: tasks.number, title: tasks.title, status: tasks.status })
    .from(tasks)
    .innerJoin(projects, and(eq(projects.id, tasks.projectId), eq(projects.workspaceId, workspaceId)))
    .where(and(eq(tasks.workspaceId, workspaceId), isNull(projects.archivedAt), ne(tasks.status, 'canceled'), visible(tasks.projectId), sql`${taskDocument} @@ ${tsquery}`))
    .orderBy(desc(sql`ts_rank(${taskDocument}, ${tsquery})`), desc(tasks.updatedAt))
    .limit(limit)
  return rows.map(({ projectKey, number, ...row }) => ({ ...row, ref: `${projectKey}-${number}` }))
}
