import { and, desc, eq, inArray, isNotNull, isNull, sql, type SQL } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { CreateNoteInput, UpdateNoteInput } from '#shared/schemas/memory'
import type { Db } from '../db'
import { agents, notes, projects, taskLabels, tasks, users } from '../db/schema'
import { requireProjectRole } from './access'
import { logActivity } from './activity'
import { requireOnEntry } from './registers'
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

async function assertTask(db: Db, workspaceId: string, projectId: string, taskId: string | null | undefined) {
  if (!taskId) {
    return
  }
  const [row] = await db.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.projectId, projectId), eq(tasks.id, taskId)))
  if (!row) {
    throw createError({ status: 400, message: 'Unknown task in this project' })
  }
}

/** Replacements only point to current notes, so that they never form a cycle. */
async function assertCurrentNote(db: Db, workspaceId: string, projectId: string, noteId: string | null | undefined) {
  if (!noteId) {
    return
  }
  const [row] = await db.select({ supersededById: notes.supersededById }).from(notes).where(and(eq(notes.workspaceId, workspaceId), eq(notes.projectId, projectId), eq(notes.id, noteId)))
  if (!row) {
    throw createError({ status: 400, message: 'Unknown note in this project' })
  }
  if (row.supersededById) {
    throw createError({ status: 400, message: 'This note is already replaced: use the note that replaces it' })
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
  await assertTask(db, workspaceId, input.projectId, input.taskId)
  await assertCurrentNote(db, workspaceId, input.projectId, input.replacesId)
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
  const projectId = await requireOnEntry(db, actorId, workspaceId, notes, noteId, 'member')
  if (input.supersededById === noteId) {
    throw createError({ status: 400, message: 'A note cannot replace itself' })
  }
  await assertTask(db, workspaceId, projectId, input.taskId)
  const [note] = await db.select({ supersededById: notes.supersededById }).from(notes).where(and(eq(notes.workspaceId, workspaceId), eq(notes.id, noteId)))
  if (input.supersededById !== note?.supersededById) {
    await assertCurrentNote(db, workspaceId, projectId, input.supersededById)
  }
  await db.transaction(async (tx) => {
    await tx.update(notes).set({ ...input, updatedAt: new Date() }).where(and(eq(notes.workspaceId, workspaceId), eq(notes.id, noteId)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'note', entityId: noteId, action: 'updated', data: { fields: Object.keys(input) } })
  })
  return getNote(db, workspaceId, noteId)
}

/** A note that replaces others cannot go: deleting it would silently bring the outdated notes back. */
export async function deleteNote(db: Db, actorId: string, workspaceId: string, noteId: string) {
  await requireOnEntry(db, actorId, workspaceId, notes, noteId, 'member')
  const [replaced] = await db.select({ id: notes.id }).from(notes).where(and(eq(notes.workspaceId, workspaceId), eq(notes.supersededById, noteId))).limit(1)
  if (replaced) {
    throw createError({ status: 409, message: 'This note replaces an older one: delete the older note, or clear its replacement, first' })
  }
  await db.transaction(async (tx) => {
    await tx.delete(notes).where(and(eq(notes.workspaceId, workspaceId), eq(notes.id, noteId)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'note', entityId: noteId, action: 'deleted' })
  })
}

const commonWords = new Set([
  'and', 'are', 'but', 'can', 'for', 'has', 'its', 'not', 'the', 'was', 'you',
  'about', 'after', 'also', 'been', 'before', 'because', 'could', 'does', 'each', 'from', 'have', 'into', 'more', 'must', 'only', 'other',
  'over', 'should', 'some', 'than', 'that', 'then', 'there', 'their', 'they', 'this', 'what', 'when', 'which', 'will', 'with', 'would',
  'aux', 'ces', 'des', 'est', 'les', 'mes', 'par', 'pas', 'que', 'qui', 'ses', 'son', 'sur', 'une',
  'ainsi', 'alors', 'apres', 'aussi', 'autre', 'avant', 'avec', 'avoir', 'cette', 'chaque', 'comme', 'dans', 'doit', 'donc', 'elle',
  'encore', 'entre', 'etre', 'faire', 'fait', 'leur', 'mais', 'meme', 'nous', 'peut', 'plus', 'pour', 'quand', 'sans', 'sont', 'tout', 'toute', 'vous'
])

/** Words of three letters or more, lowercased, without accents, common words or plural s. */
function words(text: string) {
  return new Set(text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(word => word.length >= 3 && !commonWords.has(word))
    .map(word => word.length > 3 ? word.replace(/s$/, '') : word))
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

/** Only the latest current notes are ranked, which bounds the work of a recall on a project with a long memory. */
const recallCandidates = 500

/**
 * The current notes of a project most relevant to a task or a search, best first.
 * Without task nor search, the latest notes; a search without any usable word finds nothing.
 */
export async function recallNotes(db: Db, actorId: string, workspaceId: string, projectId: string, options: { taskId?: string, q?: string, limit: number }) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'viewer')
  const current = and(eq(notes.projectId, projectId), isNull(notes.supersededById))
  if (!options.taskId && !options.q) {
    return (await selectNotes(db, workspaceId, current).orderBy(desc(notes.createdAt)).limit(options.limit)).map(withRef)
  }
  const target = await recallTarget(db, actorId, workspaceId, projectId, options.taskId, options.q)
  if (!target.taskId && !target.words.size) {
    return []
  }
  const [rows, links] = await Promise.all([
    selectNotes(db, workspaceId, current).orderBy(desc(notes.createdAt)).limit(recallCandidates),
    db
      .select({ taskId: taskLabels.taskId, labelId: taskLabels.labelId })
      .from(taskLabels)
      .where(and(eq(taskLabels.workspaceId, workspaceId), inArray(taskLabels.taskId, db.select({ id: notes.taskId }).from(notes).where(and(eq(notes.workspaceId, workspaceId), current)))))
  ])
  const labelsOf = new Map<string, string[]>()
  for (const link of links) {
    labelsOf.set(link.taskId, [...labelsOf.get(link.taskId) ?? [], link.labelId])
  }
  return rows
    .map(row => ({ row, score: relevance(row, row.taskId ? labelsOf.get(row.taskId) ?? [] : [], target) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, options.limit)
    .map(({ row }) => withRef(row))
}
