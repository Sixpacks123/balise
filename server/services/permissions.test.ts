import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import type { CreateTaskInput } from '#shared/schemas/tasks'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { hasRole, type Role } from './access'
import { addComment } from './comments'
import { inviteMember } from './invitations'
import { setGuestProjects } from './members'
import { createLabel, deleteLabel } from './labels'
import { createMilestone, deleteMilestone } from './planning'
import { createProject } from './projects'
import { createTask, deleteTask } from './tasks'
import { deleteWorkspace, renameWorkspace } from './workspaces'

const db = useTestDb()

const taskBase: Omit<CreateTaskInput, 'projectId' | 'title'> = { parentId: null, description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: [] }

async function setup(role: Role) {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const actor = role === 'owner' ? owner : await addTestMember(db, workspace.id, role)
  const project = await createProject(db, owner.id, workspace.id, { key: 'PRM', name: 'Rights', description: '' })
  const task = await createTask(db, owner.id, workspace.id, { ...taskBase, projectId: project.id, title: 'Existing' })
  const label = await createLabel(db, owner.id, workspace.id, { name: 'bug', color: 'error' })
  const milestone = await createMilestone(db, owner.id, workspace.id, { projectId: project.id, name: 'M1', description: '', targetDate: null })
  if (role === 'guest') {
    await setGuestProjects(db, owner.id, workspace.id, actor.id, [project.id])
  }
  return { actorId: actor.id, workspaceId: workspace.id, projectId: project.id, taskId: task.id, labelId: label.id, milestoneId: milestone.id }
}

type Context = Awaited<ReturnType<typeof setup>>

const actions: { name: string, minimum: Role, run: (c: Context) => Promise<unknown> }[] = [
  { name: 'create a task', minimum: 'member', run: c => createTask(db, c.actorId, c.workspaceId, { ...taskBase, projectId: c.projectId, title: 'New' }) },
  { name: 'comment a task', minimum: 'guest', run: c => addComment(db, c.actorId, c.workspaceId, c.taskId, 'Hello') },
  { name: 'delete a task', minimum: 'member', run: c => deleteTask(db, c.actorId, c.workspaceId, c.taskId) },
  { name: 'create a label', minimum: 'member', run: c => createLabel(db, c.actorId, c.workspaceId, { name: 'new', color: 'neutral' }) },
  { name: 'create a milestone', minimum: 'member', run: c => createMilestone(db, c.actorId, c.workspaceId, { projectId: c.projectId, name: 'M2', description: '', targetDate: null }) },
  { name: 'delete a label', minimum: 'admin', run: c => deleteLabel(db, c.actorId, c.workspaceId, c.labelId) },
  { name: 'delete a milestone', minimum: 'admin', run: c => deleteMilestone(db, c.actorId, c.workspaceId, c.milestoneId) },
  { name: 'create a project', minimum: 'admin', run: c => createProject(db, c.actorId, c.workspaceId, { key: 'NEW', name: 'New', description: '' }) },
  { name: 'invite someone', minimum: 'admin', run: c => inviteMember(db, c.actorId, c.workspaceId, { email: `${randomUUID()}@test.local`, role: 'member' }) },
  { name: 'rename the workspace', minimum: 'admin', run: c => renameWorkspace(db, c.actorId, c.workspaceId, { name: 'Renamed' }) },
  { name: 'delete the workspace', minimum: 'owner', run: c => deleteWorkspace(db, c.actorId, c.workspaceId) }
]

const roles: Role[] = ['viewer', 'guest', 'member', 'admin', 'owner']

describe('rights matrix', () => {
  for (const role of roles) {
    for (const action of actions) {
      const allowed = hasRole(role, action.minimum)
      it(`${role} ${allowed ? 'can' : 'cannot'} ${action.name}`, async () => {
        const context = await setup(role)
        if (allowed) {
          await expect(action.run(context)).resolves.not.toThrow()
        } else {
          await expect(action.run(context)).rejects.toMatchObject({ status: 403 })
        }
      })
    }
  }
})
