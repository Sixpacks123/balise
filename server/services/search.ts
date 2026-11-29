import { and, asc, desc, eq, ilike, isNull, ne, or, sql, type AnyColumn, type SQL } from 'drizzle-orm'
import type { SearchQuery } from '#shared/schemas/search'
import { taskRefPattern } from '#shared/schemas/tasks'
import { escapeLike, type Db } from '../db'
import { comments, decisions, members, milestones, notes, projects, tasks, users } from '../db/schema'
import { requireReader } from './access'

// Same expressions as the `*_search_idx` indexes, so that PostgreSQL can use them.
const taskDocument = sql`to_tsvector('simple', ${tasks.title} || ' ' || ${tasks.description})`
const commentDocument = sql`to_tsvector('simple', ${comments.body})`
const decisionDocument = sql`to_tsvector('simple', ${decisions.title} || ' ' || ${decisions.context} || ' ' || ${decisions.decision})`
const noteDocument = sql`to_tsvector('simple', ${notes.body})`

/** A few words of the text, from its best match, without markup. */
function excerpt(text: AnyColumn | SQL, tsquery: SQL) {
  return sql<string | null>`nullif(trim(ts_headline('simple', ${text}, ${tsquery}, 'MaxWords=20, MinWords=12, ShortWord=0, StartSel="", StopSel=""')), '')`
}

/** Every word of the query, as a prefix: `fix log` finds "Fix login". */
function prefixQuery(q: string) {
  const words = q.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.slice(0, 10) ?? []
  return words.length ? words.map(word => `${word}:*`).join(' & ') : null
}

export async function search(db: Db, actorId: string, workspaceId: string, query: SearchQuery) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  const like = `%${escapeLike(query.q)}%`
  const words = prefixQuery(query.q)
  const ref = taskRefPattern.exec(query.q.toUpperCase())
  const tsquery = sql`to_tsquery('simple', ${words ?? ''})`
  const refMatch = ref ? and(eq(projects.key, ref[1]!), eq(tasks.number, Number(ref[2]))) : undefined

  const [taskRows, commentRows, decisionRows, noteRows, projectRows, milestoneRows, memberRows] = await Promise.all([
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
    words
      ? db
          .select({ id: comments.id, projectKey: projects.key, number: tasks.number, title: tasks.title, excerpt: excerpt(comments.body, tsquery) })
          .from(comments)
          .innerJoin(tasks, and(eq(tasks.id, comments.taskId), eq(tasks.workspaceId, workspaceId)))
          .innerJoin(projects, and(eq(projects.id, tasks.projectId), eq(projects.workspaceId, workspaceId)))
          .where(and(eq(comments.workspaceId, workspaceId), isNull(projects.archivedAt), visible(tasks.projectId), sql`${commentDocument} @@ ${tsquery}`))
          .orderBy(desc(sql`ts_rank(${commentDocument}, ${tsquery})`), desc(comments.createdAt))
          .limit(query.limit)
      : [],
    words
      ? db
          .select({ id: decisions.id, projectKey: projects.key, title: decisions.title, status: decisions.status, excerpt: excerpt(sql`${decisions.context} || ' ' || ${decisions.decision}`, tsquery) })
          .from(decisions)
          .innerJoin(projects, and(eq(projects.id, decisions.projectId), eq(projects.workspaceId, workspaceId)))
          .where(and(eq(decisions.workspaceId, workspaceId), isNull(projects.archivedAt), visible(decisions.projectId), sql`${decisionDocument} @@ ${tsquery}`))
          .orderBy(desc(sql`ts_rank(${decisionDocument}, ${tsquery})`), desc(decisions.updatedAt))
          .limit(query.limit)
      : [],
    words
      ? db
          .select({ id: notes.id, projectKey: projects.key, kind: notes.kind, excerpt: excerpt(notes.body, tsquery) })
          .from(notes)
          .innerJoin(projects, and(eq(projects.id, notes.projectId), eq(projects.workspaceId, workspaceId)))
          .where(and(eq(notes.workspaceId, workspaceId), isNull(projects.archivedAt), isNull(notes.supersededById), visible(notes.projectId), sql`${noteDocument} @@ ${tsquery}`))
          .orderBy(desc(sql`ts_rank(${noteDocument}, ${tsquery})`), desc(notes.createdAt))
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
    comments: commentRows.map(({ projectKey, number, ...row }) => ({ ...row, taskRef: `${projectKey}-${number}`, projectKey })),
    decisions: decisionRows,
    notes: noteRows,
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
