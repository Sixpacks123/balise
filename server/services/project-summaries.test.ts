import { describe, expect, it } from 'vitest'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { createMilestone, createRelease, updateMilestone } from './planning'
import { listProjectSummaries } from './project-summaries'
import { createProject, updateProject } from './projects'
import { createTask } from './tasks'

const db = useTestDb()

const blank = { parentId: null, description: '', priority: 'none' as const, assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: [] }

describe('project summaries', () => {
  it('counts progress without canceled tasks and overdue open tasks', async () => {
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    const project = await createProject(db, owner.id, workspace.id, { key: 'WEB', name: 'Web', description: '' })
    const task = (title: string, status: 'todo' | 'done' | 'canceled', dueDate: string | null = null) =>
      createTask(db, owner.id, workspace.id, { ...blank, projectId: project.id, title, status, dueDate })
    await task('Done', 'done', '2026-01-01')
    await task('Late', 'todo', '2026-11-01')
    await task('Later', 'todo', '2026-12-31')
    await task('Dropped', 'canceled', '2026-11-01')

    const [summary] = await listProjectSummaries(db, owner.id, workspace.id, new Date('2026-11-29T10:00:00Z'))
    expect(summary).toMatchObject({ projectId: project.id, progress: { total: 3, done: 1 }, overdue: 1, health: null, nextDue: null })
  })

  it('takes the worst health and the nearest date of the open milestones and releases', async () => {
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    const project = await createProject(db, owner.id, workspace.id, { key: 'APP', name: 'App', description: '' })
    const late = await createMilestone(db, owner.id, workspace.id, { projectId: project.id, name: 'Beta', description: '', targetDate: '2026-01-15' })
    const release = await createRelease(db, owner.id, workspace.id, { projectId: project.id, name: 'v2', description: '', targetDate: '2099-06-01' })
    const closed = await createMilestone(db, owner.id, workspace.id, { projectId: project.id, name: 'Alpha', description: '', targetDate: '2025-01-01' })
    await createTask(db, owner.id, workspace.id, { ...blank, projectId: project.id, title: 'Open', status: 'todo', milestoneId: late.id, releaseIds: [release.id] })
    await createTask(db, owner.id, workspace.id, { ...blank, projectId: project.id, title: 'Old', status: 'todo', milestoneId: closed.id })
    await updateMilestone(db, owner.id, workspace.id, closed.id, { closed: true })

    const [summary] = await listProjectSummaries(db, owner.id, workspace.id)
    expect(summary).toMatchObject({ health: 'at_risk', nextDue: { kind: 'milestone', name: 'Beta', date: '2026-01-15' } })
  })

  it('has nothing to say about a project without milestone, release or task', async () => {
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    const project = await createProject(db, owner.id, workspace.id, { key: 'NEW', name: 'New', description: '' })

    expect(await listProjectSummaries(db, owner.id, workspace.id)).toEqual([
      { projectId: project.id, progress: { total: 0, done: 0 }, overdue: 0, health: null, nextDue: null, lastActivityAt: project.createdAt }
    ])
  })

  it('leaves out private projects and other workspaces', async () => {
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    const other = await createTestWorkspace(db, owner.id)
    const member = await addTestMember(db, workspace.id, 'member')
    const open = await createProject(db, owner.id, workspace.id, { key: 'OPEN', name: 'Open', description: '' })
    const secret = await createProject(db, owner.id, workspace.id, { key: 'HUSH', name: 'Hush', description: '' })
    await updateProject(db, owner.id, workspace.id, secret.id, { isPrivate: true })
    await createProject(db, owner.id, other.id, { key: 'ELSE', name: 'Else', description: '' })

    expect((await listProjectSummaries(db, member.id, workspace.id)).map(s => s.projectId)).toEqual([open.id])
  })
})

describe('project lead', () => {
  it('must be a member of the workspace', async () => {
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    const stranger = await createTestUser(db)
    const project = await createProject(db, owner.id, workspace.id, { key: 'LEAD', name: 'Lead', description: '' })

    expect((await updateProject(db, owner.id, workspace.id, project.id, { leadId: owner.id })).leadId).toBe(owner.id)
    await expect(updateProject(db, owner.id, workspace.id, project.id, { leadId: stranger.id })).rejects.toMatchObject({ status: 400 })
    expect((await updateProject(db, owner.id, workspace.id, project.id, { leadId: null })).leadId).toBeNull()
  })
})
