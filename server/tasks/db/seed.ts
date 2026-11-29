import { and, eq, inArray } from 'drizzle-orm'
import { createSavedFilterSchema } from '#shared/schemas/planning'
import { createTaskSchema } from '#shared/schemas/tasks'
import type { Db } from '../../db'
import { demoCycles, demoPassword, demoSavedFilters, demoUsers, demoWorkspaces, type DemoProject, type DemoTask, type DemoUser, type DemoWorkspace } from '../../db/demo'
import { members, workspaces } from '../../db/schema'
import { addComment } from '../../services/comments'
import { createLabel } from '../../services/labels'
import { addMember } from '../../services/members'
import { createReminder } from '../../services/notifications'
import { createCycle, createMilestone, createRelease, createSavedFilter, updateMilestone, updateRelease } from '../../services/planning'
import { createProject, updateProject } from '../../services/projects'
import { createTask, updateTask } from '../../services/tasks'
import { createUser, findUserByEmail, setPassword } from '../../services/users'
import { createWorkspace, deleteWorkspace } from '../../services/workspaces'

type UserIds = Record<DemoUser, string>

function day(offset: number) {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}

function pick<T>(map: Map<string, T>, name: string) {
  const value = map.get(name)
  if (!value) {
    throw new Error(`Unknown demo reference: ${name}`)
  }
  return value
}

async function upsertUsers(db: Db) {
  const passwordHash = await hashPassword(demoPassword)
  const ids = {} as UserIds
  for (const [key, { email, name }] of Object.entries(demoUsers) as [DemoUser, { email: string, name: string }][]) {
    const existing = await findUserByEmail(db, email)
    if (existing) {
      await setPassword(db, existing.id, passwordHash)
    }
    const user = existing ?? await createUser(db, { email, name, passwordHash })
    ids[key] = user!.id
  }
  return ids
}

async function removePreviousDemo(db: Db, users: UserIds) {
  const names = [...demoWorkspaces.map(w => w.name), 'Demo']
  const previous = await db
    .select({ id: workspaces.id, ownerId: members.userId })
    .from(workspaces)
    .innerJoin(members, and(eq(members.workspaceId, workspaces.id), eq(members.role, 'owner')))
    .where(and(inArray(workspaces.name, names), inArray(members.userId, Object.values(users))))
  for (const workspace of new Map(previous.map(row => [row.id, row])).values()) {
    await deleteWorkspace(db, workspace.ownerId, workspace.id)
  }
}

async function seedTask(db: Db, users: UserIds, workspaceId: string, ownerId: string, planning: Planning, task: DemoTask, parentId: string | null = null) {
  const actorId = task.assignee ? users[task.assignee] : ownerId
  const created = await createTask(db, actorId, workspaceId, createTaskSchema.parse({
    projectId: planning.projectId,
    parentId,
    title: task.title,
    description: task.description ?? '',
    status: task.status === 'backlog' ? 'backlog' : 'todo',
    priority: task.priority,
    assigneeId: task.assignee ? users[task.assignee] : null,
    dueDate: task.due === undefined ? null : day(task.due),
    recurrence: task.recurrence ?? null,
    labelIds: (task.labels ?? []).map(name => pick(planning.labels, name)),
    milestoneId: task.milestone ? pick(planning.milestones, task.milestone) : null,
    cycleId: task.cycle ? pick(planning.cycles, task.cycle) : null,
    releaseIds: (task.releases ?? []).map(name => pick(planning.releases, name))
  }))
  if (task.status !== created.status) {
    await updateTask(db, actorId, workspaceId, created.id, { status: task.status })
  }
  for (const [author, body] of task.comments ?? []) {
    await addComment(db, users[author], workspaceId, created.id, body)
  }
  if (task.remindInHours !== undefined) {
    await createReminder(db, users.demo, workspaceId, created.id, new Date(Date.now() + task.remindInHours * 60 * 60 * 1000))
  }
  for (const subtask of task.subtasks ?? []) {
    await seedTask(db, users, workspaceId, ownerId, planning, subtask, created.id)
  }
}

type Planning = {
  projectId: string
  labels: Map<string, string>
  milestones: Map<string, string>
  cycles: Map<string, string>
  releases: Map<string, string>
}

async function seedProject(db: Db, users: UserIds, workspaceId: string, ownerId: string, labels: Map<string, string>, project: DemoProject) {
  const { id: projectId } = await createProject(db, ownerId, workspaceId, { key: project.key, name: project.name, description: project.description })
  const planning: Planning = { projectId, labels, milestones: new Map(), cycles: new Map(), releases: new Map() }

  for (const milestone of project.milestones) {
    const row = await createMilestone(db, ownerId, workspaceId, {
      projectId, name: milestone.name, description: milestone.description, targetDate: milestone.target === null ? null : day(milestone.target)
    })
    planning.milestones.set(milestone.name, row.id)
  }
  for (const release of project.releases) {
    const row = await createRelease(db, ownerId, workspaceId, {
      projectId, name: release.name, description: release.description, targetDate: release.target === null ? null : day(release.target)
    })
    planning.releases.set(release.name, row.id)
  }
  if (project.cycles) {
    for (const [index, [key, { start, end }]] of Object.entries(demoCycles).entries()) {
      const row = await createCycle(db, ownerId, workspaceId, { projectId, name: `Sprint ${index + 1}`, startDate: day(start), endDate: day(end) })
      planning.cycles.set(key, row.id)
    }
  }

  for (const task of project.tasks) {
    await seedTask(db, users, workspaceId, ownerId, planning, task)
  }

  for (const milestone of project.milestones.filter(m => m.closed)) {
    await updateMilestone(db, ownerId, workspaceId, pick(planning.milestones, milestone.name), { closed: true })
  }
  for (const release of project.releases.filter(r => r.released)) {
    await updateRelease(db, ownerId, workspaceId, pick(planning.releases, release.name), { released: true })
  }

  for (const filter of demoSavedFilters) {
    if (filter.cycle && !project.cycles) {
      continue
    }
    await createSavedFilter(db, users.demo, workspaceId, createSavedFilterSchema.parse({
      projectId,
      name: filter.name,
      scope: filter.shared ? 'shared' : 'personal',
      display: filter.display,
      filter: {
        assigneeId: filter.assignee && users[filter.assignee],
        status: filter.status,
        labelId: filter.label && pick(labels, filter.label),
        cycleId: filter.cycle && pick(planning.cycles, filter.cycle)
      }
    }))
  }

  if (project.archived) {
    await updateProject(db, ownerId, workspaceId, projectId, { archived: true })
  }
}

async function seedWorkspace(db: Db, users: UserIds, workspace: DemoWorkspace) {
  const [owner, ...others] = workspace.members
  const ownerId = users[owner![0]]
  const { id: workspaceId } = await createWorkspace(db, ownerId, { name: workspace.name })
  for (const [user, role] of others) {
    await addMember(db, ownerId, workspaceId, { email: demoUsers[user].email, role })
  }
  const labels = new Map<string, string>()
  for (const [name, color] of workspace.labels) {
    labels.set(name, (await createLabel(db, ownerId, workspaceId, { name, color })).id)
  }
  for (const project of workspace.projects) {
    await seedProject(db, users, workspaceId, ownerId, labels, project)
  }
}

export default defineTask({
  meta: {
    name: 'db:seed',
    description: 'Create two demo workspaces with projects, members, tasks and planning (development only, recreated on each run)'
  },
  async run() {
    if (!import.meta.dev) {
      throw new Error('db:seed only runs on the development server')
    }
    const db = useDb()
    const users = await upsertUsers(db)
    await removePreviousDemo(db, users)
    for (const workspace of demoWorkspaces) {
      await seedWorkspace(db, users, workspace)
    }
    return { result: `Sign in with ${demoUsers.demo.email} / ${demoPassword}. Every demo account uses the same password.` }
  }
})
