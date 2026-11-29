import { and, desc, eq, inArray, isNotNull, isNull, sql, type SQL } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { CreateNoteInput, UpdateNoteInput } from '#shared/schemas/memory'
import type { Db } from '../db'
import { agents, notes, projects, taskLabels, tasks, users } from '../db/schema'
import { requireProjectRole, type Role } from './access'
import { logActivity } from './activity'
import { getTask } from './tasks'

const columns = {
  id: notes.id,
  projectId: notes.projectId,
  kind: notes.kind,
  body: notes.body,
  taskId: notes.taskId,
  supersededById: notes.supersededById,
  authorId: notes.authorId,
  authorName: users.name,
  authorIsAgent: isNotNull(agents.userId).mapWith(Boolean),
  createdAt: notes.createdAt,
  updatedAt: notes.updatedAt,
  projectKey: projects.key,
  taskNumber: tasks.number,
  taskEpicId: tasks.epicId
}

function selectNotes(db: Db, workspaceId: string, where: SQL | undefined) {
  return db
    .select(columns)
    .from(notes)
    .innerJoin(projects, eq(projects.id, notes.projectId))
    .leftJoin(tasks, eq(tasks.id, notes.taskId))
    .leftJoin(users, eq(users.id, notes.authorId))
    .leftJoin(agents, eq(agents.userId, notes.authorId))
    .where(and(eq(notes.workspaceId, workspaceId), where))
}

type NoteRow = Awaited<ReturnType<typeof selectNotes>>[number]

function withRef({ projectKey, taskNumber, taskEpicId: _, ...note }: NoteRow) {
  return { ...note, taskRef: taskNumber ? `${projectKey}-${taskNumber}` : null }
}

function notFound(): never {
  throw createError({ status: 404, message: 'Note not found' })
}

/** Role on the project of a note, which answers 404 when the actor cannot see it. */
async function requireOnNote(db: Db, actorId: string, workspaceId: string, noteId: string, minimum: Role) {
  const [row] = await db.select({ projectId: notes.projectId }).from(notes).where(and(eq(notes.workspaceId, workspaceId), eq(notes.id, noteId)))
  if (!row) {
    notFound()
  }
  await requireProjectRole(db, workspaceId, row.projectId, actorId, minimum)
  return row.projectId
}

async function assertInProject(db: Db, workspaceId: string, projectId: string, table: typeof tasks | typeof notes, id: string | null | undefined, name: string) {
  if (!id) {
    return
  }
  const [row] = await db.select({ id: table.id }).from(table).where(and(eq(table.workspaceId, workspaceId), eq(table.projectId, projectId), eq(table.id, id)))
  if (!row) {
    throw createError({ status: 400, message: `Unknown ${name} in this project` })
  }
}

async function getNote(db: Db, workspaceId: string, noteId: string) {
  const [row] = await selectNotes(db, workspaceId, eq(notes.id, noteId))
  return row ? withRef(row) : notFound()
}

/** Notes of a project, current ones first, then the replaced ones; latest first. */
export async function listNotes(db: Db, actorId: string, workspaceId: string, projectId: string) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'viewer')
  const rows = await selectNotes(db, workspaceId, eq(notes.projectId, projectId))
    .orderBy(sql`${notes.supersededById} is not null`, desc(notes.createdAt))
  return rows.map(withRef)
}

/** Records a note; the note it replaces, if any, is marked superseded by it. */
export async function createNote(db: Db, actorId: string, workspaceId: string, input: CreateNoteInput) {
  await requireProjectRole(db, workspaceId, input.projectId, actorId, 'member')
  await assertInProject(db, workspaceId, input.projectId, tasks, input.taskId, 'task')
  await assertInProject(db, workspaceId, input.projectId, notes, input.replacesId, 'note')
  const { replacesId, ...values } = input
  const id = await db.transaction(async (tx) => {
    const [row] = await tx.insert(notes).values({ ...values, workspaceId, authorId: actorId }).returning({ id: notes.id })
    if (replacesId) {
      await tx.update(notes).set({ supersededById: row!.id, updatedAt: new Date() }).where(and(eq(notes.workspaceId, workspaceId), eq(notes.id, replacesId)))
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'note', entityId: row!.id, action: 'created', data: { kind: input.kind } })
    return row!.id
  })
  return getNote(db, workspaceId, id)
}

export async function updateNote(db: Db, actorId: string, workspaceId: string, noteId: string, input: UpdateNoteInput) {
  const projectId = await requireOnNote(db, actorId, workspaceId, noteId, 'member')
  if (input.supersededById === noteId) {
    throw createError({ status: 400, message: 'A note cannot replace itself' })
  }
  await assertInProject(db, workspaceId, projectId, tasks, input.taskId, 'task')
  await assertInProject(db, workspaceId, projectId, notes, input.supersededById, 'note')
  await db.transaction(async (tx) => {
    await tx.update(notes).set({ ...input, updatedAt: new Date() }).where(and(eq(notes.workspaceId, workspaceId), eq(notes.id, noteId)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'note', entityId: noteId, action: 'updated', data: { fields: Object.keys(input) } })
  })
  return getNote(db, workspaceId, noteId)
}

export async function deleteNote(db: Db, actorId: string, workspaceId: string, noteId: string) {
  await requireOnNote(db, actorId, workspaceId, noteId, 'member')
  await db.transaction(async (tx) => {
    await tx.delete(notes).where(and(eq(notes.workspaceId, workspaceId), eq(notes.id, noteId)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'note', entityId: noteId, action: 'deleted' })
  })
}

const commonWords = new Set([
  'about', 'after', 'also', 'been', 'before', 'because', 'could', 'does', 'each', 'from', 'have', 'into', 'more', 'must', 'only', 'other',
  'over', 'should', 'some', 'than', 'that', 'then', 'there', 'their', 'they', 'this', 'what', 'when', 'which', 'will', 'with', 'would',
  'ainsi', 'alors', 'apres', 'aussi', 'autre', 'avant', 'avec', 'avoir', 'cette', 'chaque', 'comme', 'dans', 'doit', 'donc', 'elle',
  'encore', 'entre', 'etre', 'faire', 'fait', 'leur', 'mais', 'meme', 'nous', 'peut', 'plus', 'pour', 'quand', 'sans', 'sont', 'tout', 'toute', 'vous'
])

/** Words of four letters or more, lowercased, without accents, common words or plural s. */
function words(text: string) {
  return new Set(text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(word => word.length >= 4 && !commonWords.has(word))
    .map(word => word.replace(/s$/, '')))
}

type RecallTarget = { words: Set<string>, taskId?: string, epicId?: string | null, labelIds: string[] }

/** No AI: words in common, then the origin task of the note: the same task, the same epic, shared labels. */
function relevance(note: NoteRow, labelIds: string[], target: RecallTarget) {
  return [...words(note.body)].filter(word => target.words.has(word)).length
    + (note.taskId && note.taskId === target.taskId ? 3 : 0)
    + (note.taskEpicId && note.taskEpicId === target.epicId ? 2 : 0)
    + labelIds.filter(id => target.labelIds.includes(id)).length
}

async function recallTarget(db: Db, actorId: string, workspaceId: string, projectId: string, taskId: string | undefined, q: string | undefined): Promise<RecallTarget> {
  if (!taskId) {
    return { words: words(q ?? ''), labelIds: [] }
  }
  const task = await getTask(db, actorId, workspaceId, taskId)
  if (task.projectId !== projectId) {
    throw createError({ status: 400, message: 'Unknown task in this project' })
  }
  return { words: words(`${q ?? ''} ${task.title} ${task.description}`), taskId, epicId: task.epicId, labelIds: task.labelIds }
}

/**
 * The current notes of a project most relevant to a task or a search, best first.
 * Without task nor search, the latest notes.
 */
export async function recallNotes(db: Db, actorId: string, workspaceId: string, projectId: string, options: { taskId?: string, q?: string, limit: number }) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'viewer')
  const target = await recallTarget(db, actorId, workspaceId, projectId, options.taskId, options.q)
  const rows = await selectNotes(db, workspaceId, and(eq(notes.projectId, projectId), isNull(notes.supersededById))).orderBy(desc(notes.createdAt))
  if (!target.taskId && !target.words.size) {
    return rows.slice(0, options.limit).map(withRef)
  }
  const taskIds = [...new Set(rows.flatMap(row => row.taskId ?? []))]
  const links = taskIds.length
    ? await db.select({ taskId: taskLabels.taskId, labelId: taskLabels.labelId }).from(taskLabels).where(and(eq(taskLabels.workspaceId, workspaceId), inArray(taskLabels.taskId, taskIds)))
    : []
  return rows
    .map(row => ({ row, score: relevance(row, links.filter(link => link.taskId === row.taskId).map(link => link.labelId), target) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, options.limit)
    .map(({ row }) => withRef(row))
}
