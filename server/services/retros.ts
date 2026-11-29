import { and, asc, desc, eq, inArray, isNull, lt } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { CreateRetroCardInput, RetroTaskInput, UpdateRetroCardInput } from '#shared/schemas/retros'
import type { Db } from '../db'
import { cycles, projects, retroCards, retroVotes, tasks, users } from '../db/schema'
import { hasRole, requireProjectRole, requireReader, requireRole, type Role } from './access'
import { logActivity } from './activity'
import { createTask } from './tasks'

const cycleColumns = { id: cycles.id, projectId: cycles.projectId, name: cycles.name, startDate: cycles.startDate, endDate: cycles.endDate, retroHidden: cycles.retroHidden }

type Cycle = { [K in keyof typeof cycleColumns]: typeof cycles.$inferSelect[K] }

function notFound(name: string): never {
  throw createError({ status: 404, message: `${name} not found` })
}

/** Role on the project of a cycle, or on the workspace for a shared cycle. */
async function requireOnCycle(db: Db, actorId: string, workspaceId: string, cycleId: string, minimum: Role) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  const [cycle] = await db.select(cycleColumns).from(cycles).where(and(eq(cycles.workspaceId, workspaceId), eq(cycles.id, cycleId)))
  if (!cycle) {
    notFound('Cycle')
  }
  const role = cycle.projectId
    ? await requireProjectRole(db, workspaceId, cycle.projectId, actorId, minimum)
    : await requireRole(db, workspaceId, actorId, minimum)
  return { cycle, role, visible }
}

async function requireOnCard(db: Db, actorId: string, workspaceId: string, cardId: string, minimum: Role) {
  const [card] = await db
    .select({ id: retroCards.id, cycleId: retroCards.cycleId, column: retroCards.column, text: retroCards.text, authorId: retroCards.authorId, taskId: retroCards.taskId })
    .from(retroCards)
    .where(and(eq(retroCards.workspaceId, workspaceId), eq(retroCards.id, cardId)))
  if (!card) {
    notFound('Card')
  }
  return { card, ...await requireOnCycle(db, actorId, workspaceId, card.cycleId, minimum) }
}

/** While the cards are hidden, only their author reads them. */
function isMasked(cycle: Pick<Cycle, 'retroHidden'>, authorId: string | null, actorId: string) {
  return cycle.retroHidden && authorId !== actorId
}

/** The cards of a cycle by column, with their votes and task, and the actions of the previous retrospective. */
export async function getRetro(db: Db, actorId: string, workspaceId: string, cycleId: string) {
  const { cycle, visible } = await requireOnCycle(db, actorId, workspaceId, cycleId, 'viewer')
  const [previous] = await db
    .select(cycleColumns)
    .from(cycles)
    .where(and(
      eq(cycles.workspaceId, workspaceId),
      cycle.projectId ? eq(cycles.projectId, cycle.projectId) : isNull(cycles.projectId),
      lt(cycles.startDate, cycle.startDate)
    ))
    .orderBy(desc(cycles.startDate))
    .limit(1)
  const [cards, votes] = await Promise.all([
    db
      .select({
        id: retroCards.id,
        cycleId: retroCards.cycleId,
        column: retroCards.column,
        text: retroCards.text,
        authorId: retroCards.authorId,
        authorName: users.name,
        taskId: tasks.id,
        taskKey: projects.key,
        taskNumber: tasks.number,
        taskStatus: tasks.status,
        createdAt: retroCards.createdAt
      })
      .from(retroCards)
      .leftJoin(users, eq(users.id, retroCards.authorId))
      .leftJoin(tasks, and(eq(tasks.id, retroCards.taskId), visible(tasks.projectId)))
      .leftJoin(projects, eq(projects.id, tasks.projectId))
      .where(and(eq(retroCards.workspaceId, workspaceId), inArray(retroCards.cycleId, previous ? [cycle.id, previous.id] : [cycle.id])))
      .orderBy(asc(retroCards.createdAt)),
    db
      .select({ cardId: retroVotes.cardId, userId: retroVotes.userId })
      .from(retroVotes)
      .innerJoin(retroCards, eq(retroCards.id, retroVotes.cardId))
      .where(and(eq(retroVotes.workspaceId, workspaceId), eq(retroCards.cycleId, cycle.id)))
  ])
  const shown = (owner: Cycle) => cards
    .filter(card => card.cycleId === owner.id)
    .map(({ cycleId: _, taskKey, taskNumber, ...card }) => ({
      ...card,
      text: isMasked(owner, card.authorId, actorId) ? null : card.text,
      taskRef: taskKey && taskNumber ? `${taskKey}-${taskNumber}` : null
    }))
  const previousActions = previous ? shown(previous).filter(card => card.column === 'action') : []
  return {
    cycleId: cycle.id,
    projectId: cycle.projectId,
    name: cycle.name,
    startDate: cycle.startDate,
    endDate: cycle.endDate,
    hidden: cycle.retroHidden,
    cards: shown(cycle).map(card => ({
      ...card,
      votes: votes.filter(vote => vote.cardId === card.id).length,
      voted: votes.some(vote => vote.cardId === card.id && vote.userId === actorId)
    })),
    previous: previous && previousActions.length ? { cycleId: previous.id, name: previous.name, actions: previousActions } : null
  }
}

export async function addRetroCard(db: Db, actorId: string, workspaceId: string, cycleId: string, input: CreateRetroCardInput) {
  const { cycle } = await requireOnCycle(db, actorId, workspaceId, cycleId, 'member')
  return db.transaction(async (tx) => {
    const [card] = await tx.insert(retroCards).values({ workspaceId, cycleId, authorId: actorId, ...input }).returning({ id: retroCards.id, column: retroCards.column, text: retroCards.text })
    await logActivity(tx, { workspaceId, actorId, entityType: 'retro', entityId: cycleId, action: 'card_added', data: { name: cycle.name, column: input.column } })
    return card!
  })
}

export async function updateRetroCard(db: Db, actorId: string, workspaceId: string, cardId: string, input: UpdateRetroCardInput) {
  const { card, cycle } = await requireOnCard(db, actorId, workspaceId, cardId, 'member')
  if (card.authorId !== actorId) {
    throw createError({ status: 403, message: 'Only the author can edit a card' })
  }
  await db.transaction(async (tx) => {
    await tx.update(retroCards).set(input).where(and(eq(retroCards.workspaceId, workspaceId), eq(retroCards.id, cardId)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'retro', entityId: cycle.id, action: 'card_updated', data: { name: cycle.name } })
  })
}

export async function deleteRetroCard(db: Db, actorId: string, workspaceId: string, cardId: string) {
  const { card, cycle, role } = await requireOnCard(db, actorId, workspaceId, cardId, 'member')
  if (card.authorId !== actorId && !hasRole(role, 'admin')) {
    throw createError({ status: 403, message: 'Only the author or an admin can delete a card' })
  }
  await db.transaction(async (tx) => {
    await tx.delete(retroCards).where(and(eq(retroCards.workspaceId, workspaceId), eq(retroCards.id, cardId)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'retro', entityId: cycle.id, action: 'card_deleted', data: { name: cycle.name } })
  })
}

/** Adds the vote of the actor on a card, or takes it back. */
export async function toggleRetroVote(db: Db, actorId: string, workspaceId: string, cardId: string) {
  const { cycle } = await requireOnCard(db, actorId, workspaceId, cardId, 'member')
  return db.transaction(async (tx) => {
    const removed = await tx
      .delete(retroVotes)
      .where(and(eq(retroVotes.workspaceId, workspaceId), eq(retroVotes.cardId, cardId), eq(retroVotes.userId, actorId)))
      .returning({ cardId: retroVotes.cardId })
    if (!removed.length) {
      await tx.insert(retroVotes).values({ workspaceId, cardId, userId: actorId })
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'retro', entityId: cycle.id, action: 'voted', data: { name: cycle.name } })
    return { voted: !removed.length }
  })
}

export async function setRetroHidden(db: Db, actorId: string, workspaceId: string, cycleId: string, hidden: boolean) {
  const { cycle } = await requireOnCycle(db, actorId, workspaceId, cycleId, 'member')
  await db.transaction(async (tx) => {
    await tx.update(cycles).set({ retroHidden: hidden }).where(and(eq(cycles.workspaceId, workspaceId), eq(cycles.id, cycleId)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'retro', entityId: cycleId, action: hidden ? 'hidden' : 'revealed', data: { name: cycle.name } })
  })
}

/** Turns an action card into a task of a project of the cycle, linked to the card. */
export async function createRetroTask(db: Db, actorId: string, workspaceId: string, cardId: string, input: RetroTaskInput) {
  const { card, cycle } = await requireOnCard(db, actorId, workspaceId, cardId, 'member')
  if (card.column !== 'action') {
    throw createError({ status: 400, message: 'Only an action card becomes a task' })
  }
  if (isMasked(cycle, card.authorId, actorId)) {
    throw createError({ status: 400, message: 'Reveal the cards first' })
  }
  if (card.taskId) {
    throw createError({ status: 409, message: 'This card already has a task' })
  }
  if (cycle.projectId && cycle.projectId !== input.projectId) {
    throw createError({ status: 400, message: 'The task goes in the project of the cycle' })
  }
  const [firstLine = '', ...rest] = card.text.split('\n')
  const task = await createTask(db, actorId, workspaceId, {
    projectId: input.projectId,
    parentId: null,
    title: firstLine.trim().slice(0, 200),
    description: rest.join('\n').trim(),
    status: 'todo',
    priority: 'none',
    assigneeId: input.assigneeId,
    dueDate: input.dueDate,
    recurrence: null,
    labelIds: [],
    milestoneId: null,
    cycleId: null,
    releaseIds: []
  })
  await db.transaction(async (tx) => {
    await tx.update(retroCards).set({ taskId: task.id }).where(and(eq(retroCards.workspaceId, workspaceId), eq(retroCards.id, cardId)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'retro', entityId: cycle.id, action: 'task_created', data: { name: cycle.name, ref: task.ref } })
  })
  return { taskId: task.id, taskRef: task.ref }
}
