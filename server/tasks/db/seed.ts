import { createTaskSchema, type TaskPriority, type TaskStatus } from '#shared/schemas/tasks'
import { createLabel } from '../../services/labels'
import { createMilestone } from '../../services/planning'
import { createProject } from '../../services/projects'
import { createTask } from '../../services/tasks'
import { createUser, findUserByEmail } from '../../services/users'
import { createWorkspace } from '../../services/workspaces'

const DEMO_EMAIL = 'demo@balise.local'
const DEMO_PASSWORD = 'demo1234'

const demoTasks: { title: string, status: TaskStatus, priority: TaskPriority, label?: 'bug' | 'feature' }[] = [
  { title: 'Set up the GitLab webhook', status: 'done', priority: 'high' },
  { title: 'Write the onboarding guide', status: 'in_progress', priority: 'medium', label: 'feature' },
  { title: 'Fix the login redirect loop', status: 'todo', priority: 'urgent', label: 'bug' },
  { title: 'Add keyboard shortcuts to the board', status: 'backlog', priority: 'low', label: 'feature' }
]

export default defineTask({
  meta: {
    name: 'db:seed',
    description: 'Create a demo account with a workspace, a project and a few tasks (development only)'
  },
  async run() {
    if (!import.meta.dev) {
      throw new Error('db:seed only runs on the development server')
    }
    const db = useDb()
    if (await findUserByEmail(db, DEMO_EMAIL)) {
      return { result: `${DEMO_EMAIL} already exists` }
    }
    const user = await createUser(db, { email: DEMO_EMAIL, name: 'Demo', passwordHash: await hashPassword(DEMO_PASSWORD) })
    if (!user) {
      return { result: `${DEMO_EMAIL} already exists` }
    }
    const workspace = await createWorkspace(db, user.id, { name: 'Demo' })
    const project = await createProject(db, user.id, workspace.id, { key: 'BAL', name: 'Balise', description: 'Demo project' })
    const labels = {
      bug: await createLabel(db, user.id, workspace.id, { name: 'bug', color: 'error' }),
      feature: await createLabel(db, user.id, workspace.id, { name: 'feature', color: 'info' })
    }
    const milestone = await createMilestone(db, user.id, workspace.id, { projectId: project.id, name: 'MVP', description: '', targetDate: null })
    for (const task of demoTasks) {
      await createTask(db, user.id, workspace.id, createTaskSchema.parse({
        projectId: project.id,
        title: task.title,
        status: task.status,
        priority: task.priority,
        assigneeId: user.id,
        labelIds: task.label ? [labels[task.label].id] : [],
        milestoneId: milestone.id
      }))
    }
    return { result: `Sign in with ${DEMO_EMAIL} / ${DEMO_PASSWORD}` }
  }
})
