import { describe, expect, it } from 'vitest'
import { createNoteSchema } from '#shared/schemas/memory'
import { createDecisionSchema } from '#shared/schemas/registers'
import type { CreateTaskInput } from '#shared/schemas/tasks'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { createAgent } from './agents'
import { addComment } from './comments'
import { setGuestProjects } from './members'
import { createNote } from './memory'
import { createMilestone } from './planning'
import { createProject, updateProject } from './projects'
import { createDecision } from './registers'
import { search } from './search'
import { createTask } from './tasks'

const db = useTestDb()

const base: Omit<CreateTaskInput, 'projectId' | 'title'> = { parentId: null, description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: [] }

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'BAL', name: 'Balise', description: '' })
  return { owner, workspace, project }
}

describe('search', () => {
  it('finds tasks by word prefixes in the title and the description', async () => {
    const { owner, workspace, project } = await setup()
    await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Fix login redirect' })
    await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Dark mode', description: 'The login page stays white' })
    await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Unrelated' })

    const { tasks } = await search(db, owner.id, workspace.id, { q: 'logi', limit: 8 })
    expect(tasks.map(task => task.title).sort()).toEqual(['Dark mode', 'Fix login redirect'])
    expect((await search(db, owner.id, workspace.id, { q: 'fix redir', limit: 8 })).tasks).toHaveLength(1)
    expect((await search(db, owner.id, workspace.id, { q: '&|!:*', limit: 8 })).tasks).toHaveLength(0)
  })

  it('puts the task matching a reference first', async () => {
    const { owner, workspace, project } = await setup()
    await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'One' })
    const second = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Two' })

    const { tasks } = await search(db, owner.id, workspace.id, { q: 'bal-2', limit: 8 })
    expect(tasks[0]).toMatchObject({ id: second.id, ref: 'BAL-2' })
  })

  it('finds projects, milestones and members', async () => {
    const { owner, workspace, project } = await setup()
    await createMilestone(db, owner.id, workspace.id, { projectId: project.id, name: 'Beta launch', description: '', targetDate: null })

    expect((await search(db, owner.id, workspace.id, { q: 'balis', limit: 8 })).projects).toHaveLength(1)
    expect((await search(db, owner.id, workspace.id, { q: 'beta', limit: 8 })).milestones).toMatchObject([{ name: 'Beta launch', projectKey: 'BAL' }])
    expect((await search(db, owner.id, workspace.id, { q: owner.email.slice(0, 8), limit: 8 })).members).toMatchObject([{ userId: owner.id }])
  })

  it('finds comments, decisions and current notes, with an excerpt around the match', async () => {
    const { owner, workspace, project } = await setup()
    const task = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Search' })
    await addComment(db, owner.id, workspace.id, task.id, 'Long ago, in the first weeks of the project, we tried several things before settling on this. PostgreSQL full text search is enough for now.')
    await createDecision(db, owner.id, workspace.id, createDecisionSchema.parse({ projectId: project.id, title: 'Search engine', context: 'Elasticsearch is heavy', decision: 'Keep PostgreSQL' }))
    const old = await createNote(db, owner.id, workspace.id, createNoteSchema.parse({ projectId: project.id, body: 'Tests run on PostgreSQL 15' }))
    await createNote(db, owner.id, workspace.id, createNoteSchema.parse({ projectId: project.id, kind: 'convention', body: 'Tests run on PostgreSQL 16', replacesId: old.id }))

    const results = await search(db, owner.id, workspace.id, { q: 'postgre', limit: 8 })
    expect(results.tasks).toHaveLength(0)
    expect(results.comments).toMatchObject([{ taskRef: 'BAL-1', title: 'Search', excerpt: expect.stringContaining('PostgreSQL full text search') }])
    expect(results.comments[0]!.excerpt).not.toContain('Long ago')
    expect(results.decisions).toMatchObject([{ projectKey: 'BAL', title: 'Search engine', status: 'proposed', excerpt: 'Elasticsearch is heavy Keep PostgreSQL' }])
    expect(results.notes).toMatchObject([{ projectKey: 'BAL', kind: 'convention', excerpt: 'Tests run on PostgreSQL 16' }])
    expect((await search(db, owner.id, workspace.id, { q: 'search engine', limit: 8 })).decisions).toHaveLength(1)
    await createDecision(db, owner.id, workspace.id, createDecisionSchema.parse({ projectId: project.id, title: 'Monorepo' }))
    expect((await search(db, owner.id, workspace.id, { q: 'monorepo', limit: 8 })).decisions).toMatchObject([{ title: 'Monorepo', excerpt: null }])
  })

  it('stays within the workspace and the projects a guest, a member or a restricted agent can see', async () => {
    const { owner, workspace, project } = await setup()
    const hidden = await createProject(db, owner.id, workspace.id, { key: 'HID', name: 'Hidden', description: '' })
    await updateProject(db, owner.id, workspace.id, hidden.id, { isPrivate: true })
    await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Shared roadmap' })
    const secret = await createTask(db, owner.id, workspace.id, { ...base, projectId: hidden.id, title: 'Secret roadmap' })
    await addComment(db, owner.id, workspace.id, secret.id, 'The roadmap slips')
    await createDecision(db, owner.id, workspace.id, createDecisionSchema.parse({ projectId: hidden.id, title: 'Roadmap freeze' }))
    await createNote(db, owner.id, workspace.id, createNoteSchema.parse({ projectId: hidden.id, body: 'The roadmap lives in Balise' }))
    const guest = await addTestMember(db, workspace.id, 'guest')
    await setGuestProjects(db, owner.id, workspace.id, guest.id, [project.id])
    const member = await addTestMember(db, workspace.id, 'member')
    const agent = await createAgent(db, owner.id, workspace.id, { name: 'Claude Code', access: 'read', projectIds: [project.id] })

    for (const reader of [guest.id, member.id, agent.id]) {
      const visible = await search(db, reader, workspace.id, { q: 'roadmap', limit: 8 })
      expect(visible.tasks.map(task => task.title)).toEqual(['Shared roadmap'])
      expect([...visible.comments, ...visible.decisions, ...visible.notes]).toHaveLength(0)
      expect((await search(db, reader, workspace.id, { q: 'hidden', limit: 8 })).projects).toHaveLength(0)
    }
    expect((await search(db, owner.id, workspace.id, { q: 'roadmap', limit: 8 })).notes).toHaveLength(1)
    const other = await createTestWorkspace(db, owner.id)
    expect(await search(db, owner.id, other.id, { q: 'roadmap', limit: 8 })).toMatchObject({ comments: [], decisions: [], notes: [] })

    const outsider = await createTestUser(db)
    await expect(search(db, outsider.id, workspace.id, { q: 'roadmap', limit: 8 })).rejects.toMatchObject({ status: 404 })
  })
})
