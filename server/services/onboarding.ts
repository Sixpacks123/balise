import { and, eq, inArray, isNull, like, not } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { ExampleLocale, OnboardingStep } from '#shared/schemas/onboarding'
import type { TaskPriority, TaskStatus } from '#shared/schemas/tasks'
import { isUniqueViolation, type Db } from '../db'
import { agents, apiTokens, favorites, gitlabLinks, invitations, labels, members, milestones, projects, recentItems, savedFilters, tasks } from '../db/schema'
import { requireProjectRole, requireRole } from './access'
import { logActivity } from './activity'
import { createLabel } from './labels'
import { createCycle, createMilestone } from './planning'
import { createProject } from './projects'
import { createTask } from './tasks'

type ExampleTask = {
  title: string
  status: TaskStatus
  priority: TaskPriority
  labels?: ExampleLabel[]
  due?: number
  milestone?: boolean
  cycle?: boolean
  assigned?: boolean
  description?: string
  subtasks?: string[]
}

const exampleLabels = { design: { name: 'Design', color: 'secondary' }, bug: { name: 'Bug', color: 'error' }, docs: { name: 'Docs', color: 'info' } } as const
type ExampleLabel = keyof typeof exampleLabels

const examples: Record<ExampleLocale, { name: string, description: string, milestone: string, milestoneDescription: string, tasks: ExampleTask[] }> = {
  en: {
    name: 'Example: website launch',
    description: 'A sample project to see each view filled in. Delete it from the Projects page when you no longer need it.',
    milestone: 'Public launch',
    milestoneDescription: 'The site is online and announced.',
    tasks: [
      { title: 'Write the brief', status: 'done', priority: 'medium', labels: ['docs'], due: -10, milestone: true, description: 'Goals, audience and pages of the site. Open the other views of the project: board, calendar, roadmap and cycles.' },
      { title: 'Choose the hosting', status: 'done', priority: 'low', due: -6, milestone: true },
      { title: 'Design the homepage', status: 'in_review', priority: 'high', labels: ['design'], due: 2, milestone: true, cycle: true, assigned: true, subtasks: ['Mobile version'] },
      { title: 'Build the contact form', status: 'in_progress', priority: 'medium', due: 5, milestone: true, cycle: true, assigned: true },
      { title: 'Fix the menu on mobile', status: 'in_progress', priority: 'urgent', labels: ['bug'], due: -1, cycle: true, assigned: true },
      { title: 'Write the legal notice', status: 'todo', priority: 'medium', labels: ['docs'], due: 9, milestone: true, cycle: true },
      { title: 'Prepare the launch email', status: 'todo', priority: 'low', due: 18, milestone: true, assigned: true },
      { title: 'Add a blog', status: 'backlog', priority: 'none' },
      { title: 'Translate the site into Spanish', status: 'backlog', priority: 'low' },
      { title: 'Animated intro video', status: 'canceled', priority: 'none', labels: ['design'] }
    ]
  },
  fr: {
    name: 'Exemple : lancement du site',
    description: 'Un projet exemple pour voir chaque vue remplie. Supprimez-le depuis la page Projets quand vous n\'en avez plus besoin.',
    milestone: 'Lancement public',
    milestoneDescription: 'Le site est en ligne et annoncé.',
    tasks: [
      { title: 'Rédiger le cahier des charges', status: 'done', priority: 'medium', labels: ['docs'], due: -10, milestone: true, description: 'Objectifs, public et pages du site. Ouvrez les autres vues du projet : kanban, calendrier, roadmap et cycles.' },
      { title: 'Choisir l\'hébergement', status: 'done', priority: 'low', due: -6, milestone: true },
      { title: 'Maquetter la page d\'accueil', status: 'in_review', priority: 'high', labels: ['design'], due: 2, milestone: true, cycle: true, assigned: true, subtasks: ['Version mobile'] },
      { title: 'Développer le formulaire de contact', status: 'in_progress', priority: 'medium', due: 5, milestone: true, cycle: true, assigned: true },
      { title: 'Corriger le menu sur mobile', status: 'in_progress', priority: 'urgent', labels: ['bug'], due: -1, cycle: true, assigned: true },
      { title: 'Rédiger les mentions légales', status: 'todo', priority: 'medium', labels: ['docs'], due: 9, milestone: true, cycle: true },
      { title: 'Préparer l\'email de lancement', status: 'todo', priority: 'low', due: 18, milestone: true, assigned: true },
      { title: 'Ajouter un blog', status: 'backlog', priority: 'none' },
      { title: 'Traduire le site en espagnol', status: 'backlog', priority: 'low' },
      { title: 'Vidéo d\'intro animée', status: 'canceled', priority: 'none', labels: ['design'] }
    ]
  }
}

function day(offset: number, now: Date) {
  const date = new Date(now)
  date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}

/** DEMO, or DEMO2, DEMO3… when a real project already took the key. */
async function freeExampleKey(db: Db, workspaceId: string) {
  const taken = new Set((await db.select({ key: projects.key }).from(projects).where(and(eq(projects.workspaceId, workspaceId), like(projects.key, 'DEMO%')))).map(row => row.key))
  let index = 1
  while (taken.has(index === 1 ? 'DEMO' : `DEMO${index}`)) index++
  return index === 1 ? 'DEMO' : `DEMO${index}`
}

/** Labels are shared by the workspace: the example reuses those that already exist under the same name. */
async function exampleLabelIds(db: Db, actorId: string, workspaceId: string) {
  const existing = await db.select({ id: labels.id, name: labels.name }).from(labels).where(eq(labels.workspaceId, workspaceId))
  const ids = {} as Record<ExampleLabel, string>
  for (const [key, label] of Object.entries(exampleLabels) as [ExampleLabel, typeof exampleLabels[ExampleLabel]][]) {
    ids[key] = existing.find(row => row.name.toLowerCase() === label.name.toLowerCase())?.id ?? (await createLabel(db, actorId, workspaceId, label)).id
  }
  return ids
}

/** A project filled with tasks in every status, labels, a milestone and a cycle, built with the usual services in one transaction. */
export async function createExampleProject(db: Db, actorId: string, workspaceId: string, locale: ExampleLocale, now = new Date()) {
  await requireRole(db, workspaceId, actorId, 'admin')
  const [existing] = await db.select({ key: projects.key }).from(projects).where(and(eq(projects.workspaceId, workspaceId), eq(projects.isExample, true)))
  if (existing) {
    throw createError({ status: 409, message: `The example project ${existing.key} already exists` })
  }
  const example = examples[locale]
  return db.transaction(async (tx) => {
    // One example per workspace: a concurrent creation fails on the unique index.
    const project = await createProject(tx, actorId, workspaceId, { key: await freeExampleKey(tx, workspaceId), name: example.name, description: example.description, isExample: true })
      .catch((error: unknown) => {
        throw isUniqueViolation(error) ? createError({ status: 409, message: 'The example project already exists' }) : error
      })
    const labelIds = await exampleLabelIds(tx, actorId, workspaceId)
    const milestone = await createMilestone(tx, actorId, workspaceId, { projectId: project.id, name: example.milestone, description: example.milestoneDescription, targetDate: day(21, now) })
    const cycle = await createCycle(tx, actorId, workspaceId, { projectId: project.id, name: 'Sprint 1', startDate: day(-3, now), endDate: day(10, now) })
    for (const task of example.tasks) {
      const fields = {
        projectId: project.id,
        description: task.description ?? '',
        priority: task.priority,
        assigneeId: task.assigned ? actorId : null,
        recurrence: null,
        labelIds: task.labels?.map(label => labelIds[label]) ?? [],
        milestoneId: task.milestone ? milestone.id : null,
        cycleId: task.cycle ? cycle.id : null,
        releaseIds: []
      }
      const parent = await createTask(tx, actorId, workspaceId, { ...fields, parentId: null, title: task.title, status: task.status, dueDate: task.due === undefined ? null : day(task.due, now) })
      for (const title of task.subtasks ?? []) {
        await createTask(tx, actorId, workspaceId, { ...fields, parentId: parent.id, title, status: 'todo', description: '', labelIds: [], dueDate: null })
      }
    }
    return project
  })
}

/** Only an example project can be deleted: a real one is archived. */
export async function deleteExampleProject(db: Db, actorId: string, workspaceId: string, projectId: string) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'admin')
  await db.transaction(async (tx) => {
    // Favorites and recent items point to their item without a foreign key: read the ids before the cascade.
    const [taskRows, filterRows] = await Promise.all([
      tx.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.projectId, projectId))),
      tx.select({ id: savedFilters.id }).from(savedFilters).where(and(eq(savedFilters.workspaceId, workspaceId), eq(savedFilters.projectId, projectId)))
    ])
    const [row] = await tx
      .delete(projects)
      .where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, projectId), eq(projects.isExample, true)))
      .returning({ id: projects.id, key: projects.key, name: projects.name })
    if (!row) {
      throw createError({ status: 409, message: 'Only the example project can be deleted; archive a real project instead' })
    }
    const itemIds = [row.id, ...taskRows.map(task => task.id), ...filterRows.map(filter => filter.id)]
    await tx.delete(favorites).where(and(eq(favorites.workspaceId, workspaceId), inArray(favorites.itemId, itemIds)))
    await tx.delete(recentItems).where(and(eq(recentItems.workspaceId, workspaceId), inArray(recentItems.itemId, itemIds)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'project', entityId: row.id, action: 'deleted', data: { key: row.key, name: row.name } })
  })
}

/** Each step is read from the data, leaving out the example project; only hiding the checklist is stored. */
export async function getOnboarding(db: Db, actorId: string, workspaceId: string) {
  await requireRole(db, workspaceId, actorId, 'admin')
  const real = and(eq(projects.workspaceId, workspaceId), not(projects.isExample))
  const exists = async (query: Promise<unknown[]>) => (await query).length > 0
  const [[member], projectRows, [example], ...found] = await Promise.all([
    db.select({ hiddenAt: members.onboardingHiddenAt }).from(members).where(and(eq(members.workspaceId, workspaceId), eq(members.userId, actorId))),
    db.select({ kind: projects.kind }).from(projects).where(real),
    db.select({ id: projects.id, key: projects.key }).from(projects).where(and(eq(projects.workspaceId, workspaceId), eq(projects.isExample, true))),
    exists(db.select({ id: members.userId }).from(members).leftJoin(agents, eq(agents.userId, members.userId)).where(and(eq(members.workspaceId, workspaceId), not(eq(members.userId, actorId)), isNull(agents.userId))).limit(1)),
    exists(db.select({ id: invitations.id }).from(invitations).where(eq(invitations.workspaceId, workspaceId)).limit(1)),
    exists(db.select({ id: tasks.id }).from(tasks).innerJoin(projects, eq(projects.id, tasks.projectId)).where(and(eq(tasks.workspaceId, workspaceId), real)).limit(1)),
    exists(db.select({ id: milestones.id }).from(milestones).innerJoin(projects, eq(projects.id, milestones.projectId)).where(and(eq(milestones.workspaceId, workspaceId), real)).limit(1)),
    exists(db.select({ id: gitlabLinks.id }).from(gitlabLinks).innerJoin(projects, eq(projects.id, gitlabLinks.projectId)).where(and(eq(gitlabLinks.workspaceId, workspaceId), real)).limit(1)),
    exists(db.select({ id: apiTokens.id }).from(apiTokens).where(eq(apiTokens.workspaceId, workspaceId)).limit(1))
  ])
  const [otherMember, invitation, task, milestone, gitlab, token] = found
  const done: Record<OnboardingStep, boolean> = { project: projectRows.length > 0, member: !!(otherMember || invitation), task: !!task, milestone: !!milestone, gitlab: !!gitlab, token: !!token }
  // GitLab only concerns development projects.
  const withGitlab = !projectRows.length || projectRows.some(project => project.kind === 'development')
  const steps = (Object.keys(done) as OnboardingStep[]).filter(step => step !== 'gitlab' || withGitlab).map(step => ({ step, done: done[step] }))
  return { hidden: !!member?.hiddenAt, steps, example: example ?? null }
}

export async function setOnboardingHidden(db: Db, actorId: string, workspaceId: string, hidden: boolean) {
  await requireRole(db, workspaceId, actorId, 'admin')
  await db.update(members).set({ onboardingHiddenAt: hidden ? new Date() : null }).where(and(eq(members.workspaceId, workspaceId), eq(members.userId, actorId)))
  return getOnboarding(db, actorId, workspaceId)
}
