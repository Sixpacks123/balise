import { randomUUID } from 'node:crypto'
import { and, asc, desc, eq, isNull, lt, or } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { CreateRetroCardInput, RetroTaskInput, UpdateRetroCardInput } from '#shared/schemas/retros'
import type { CreateTaskInput } from '#shared/schemas/tasks'
import type { Db } from '../db'
import { cycles, projects, retroCards, retroVotes, tasks, users } from '../db/schema'
import { hasRole, notFound, requireReader, type Role } from './access'
import { logActivity, publishEvent } from './activity'
import { requireOn } from './planning'
import { requireModule } from './projects'
import { assertNewTask, insertTask } from './tasks'

const cycleColumns = { id: cycles.id, projectId: cycles.projectId, name: cycles.name, startDate: cycles.startDate, endDate: cycles.endDate, retroHidden: cycles.retroHidden }

type Cycle = Pick<typeof cycles.$inferSelect, keyof typeof cycleColumns>

/** Role on the project of a cycle, or on the workspace for a shared cycle. */
async function requireOnCycle(db: Db, actorId: string, workspaceId: string, cycleId: string, minimum: Role) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  const [cycle] = await db.select(cycleColumns).from(cycles).where(and(eq(cycles.workspaceId, workspaceId), eq(cycles.id, cycleId)))
  if (!cycle) {
    notFound('Cycle')
  }
  const role = await requireOn(db, actorId, workspaceId, cycle.projectId, minimum)
  if (cycle.projectId) {
    await requireModule(db, workspaceId, cycle.projectId, 'cycles')
  }
  return { cycle, role, visible }
}

async function requireOnCard(db: Db, actorId: string, workspaceId: string, cardId: string, minimum: Role) {
  const [card] = await db
    .select({ id: retroCards.id, cycleId: retroCards.cycleId, column: retroCards.column, text: retroCards.text, authorId: retroCards.authorId })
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

/** The cards of a cycle, with their votes and task, and the actions of the previous retrospective. */
export async function getRetro(db: Db, actorId: string, workspaceId: string, cycleId: string) {
  const { cycle, role, visible } = await requireOnCycle(db, actorId, workspaceId, cycleId, 'viewer')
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
        linkedTaskId: retroCards.taskId,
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
      .where(and(
        eq(retroCards.workspaceId, workspaceId),
        or(
          eq(retroCards.cycleId, cycle.id),
          previous ? and(eq(retroCards.cycleId, previous.id), eq(retroCards.column, 'action')) : undefined
        )
      ))
      .orderBy(asc(retroCards.createdAt)),
    db
      .select({ cardId: retroVotes.cardId, userId: retroVotes.userId })
      .from(retroVotes)
      .innerJoin(retroCards, and(eq(retroCards.id, retroVotes.cardId), eq(retroCards.workspaceId, workspaceId)))
      .where(and(eq(retroVotes.workspaceId, workspaceId), eq(retroCards.cycleId, cycle.id)))
  ])
  const shown = (owner: Cycle) => cards
    .filter(card => card.cycleId === owner.id)
    .map(({ cycleId: _, linkedTaskId, taskId, taskKey, taskNumber, taskStatus, ...card }) => {
      const masked = isMasked(owner, card.authorId, actorId)
      return {
        ...card,
        text: masked ? null : card.text,
        hasTask: linkedTaskId !== null,
        taskId: masked ? null : taskId,
        taskRef: !masked && taskKey && taskNumber ? `${taskKey}-${taskNumber}` : null,
        taskStatus: masked ? null : taskStatus
      }
    })
  const previousActions = previous ? shown(previous) : []
  return {
    cycleId: cycle.id,
    projectId: cycle.projectId,
    name: cycle.name,
    startDate: cycle.startDate,
    endDate: cycle.endDate,
    hidden: cycle.retroHidden,
    canEdit: hasRole(role, 'member'),
    canManage: hasRole(role, 'admin'),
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
    await logActivity(tx, { workspaceId, actorId, entityType: 'retro', entityId: cycleId, action: 'card_added', data: { name: cycle.name } })
    return card!
  })
}

export async function updateRetroCard(db: Db, actorId: string, workspaceId: string, cardId: string, input: UpdateRetroCardInput) {
  const { card, cycle } = await requireOnCard(db, actorId, workspaceId, cardId, 'member')
  if (card.authorId !== actorId) {
    throw createError({ status: 403, message: 'Only the author can edit a card' })
  }
  if (!Object.values(input).some(value => value !== undefined)) {
    return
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

/** Adds the vote of the actor on a card, or takes it back. Votes stay out of the shared log. */
export async function toggleRetroVote(db: Db, actorId: string, workspaceId: string, cardId: string) {
  const { card, cycle } = await requireOnCard(db, actorId, workspaceId, cardId, 'member')
  if (isMasked(cycle, card.authorId, actorId)) {
    throw createError({ status: 400, message: 'Reveal the cards first' })
  }
  return db.transaction(async (tx) => {
    const removed = await tx
      .delete(retroVotes)
      .where(and(eq(retroVotes.workspaceId, workspaceId), eq(retroVotes.cardId, cardId), eq(retroVotes.userId, actorId)))
      .returning({ cardId: retroVotes.cardId })
    if (!removed.length) {
      await tx.insert(retroVotes).values({ workspaceId, cardId, userId: actorId })
    }
    await publishEvent(tx, workspaceId, { id: randomUUID(), entityType: 'retro', entityId: cycle.id, action: 'voted', actorId, createdAt: new Date() })
    return { voted: !removed.length }
  })
}

export async function setRetroHidden(db: Db, actorId: string, workspaceId: string, cycleId: string, hidden: boolean) {
  const { cycle } = await requireOnCycle(db, actorId, workspaceId, cycleId, 'member')
  if (cycle.retroHidden === hidden) {
    return
  }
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
  if (cycle.projectId && cycle.projectId !== input.projectId) {
    throw createError({ status: 400, message: 'The task goes in the project of the cycle' })
  }
  const [firstLine = '', ...rest] = card.text.split('\n')
  const task: CreateTaskInput = {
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
  }
  await assertNewTask(db, actorId, workspaceId, task)
  return db.transaction(async (tx) => {
    const id = await insertTask(tx, actorId, workspaceId, task)
    const [linked] = await tx
      .update(retroCards)
      .set({ taskId: id })
      .where(and(eq(retroCards.workspaceId, workspaceId), eq(retroCards.id, cardId), isNull(retroCards.taskId)))
      .returning({ id: retroCards.id })
    if (!linked) {
      throw createError({ status: 409, message: 'This card already has a task' })
    }
    const [created] = await tx.select({ key: projects.key, number: tasks.number }).from(tasks).innerJoin(projects, eq(projects.id, tasks.projectId)).where(eq(tasks.id, id))
    const ref = `${created!.key}-${created!.number}`
    await logActivity(tx, { workspaceId, actorId, entityType: 'retro', entityId: cycle.id, action: 'task_created', data: { name: cycle.name, ref } })
    return { taskId: id, taskRef: ref }
  })
}
