import { describe, expect, it } from 'vitest'
import { taskStatuses } from '#shared/schemas/tasks'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { listActivity } from './activity'
import { addFavorite, listFavorites, listRecents, recordRecent } from './favorites'
import { createLabel, listLabels } from './labels'
import { createExampleProject, deleteExampleProject, getOnboarding, setOnboardingHidden } from './onboarding'
import { createMilestone, listCycles, listMilestones } from './planning'
import { createProject, listProjects } from './projects'
import { createTask, listTasks } from './tasks'
import { createApiToken } from './tokens'

const db = useTestDb()

const pending = (steps: { step: string, done: boolean }[]) => steps.filter(item => !item.done).map(item => item.step)

describe('onboarding', () => {
  it('fills an example project with the usual services, in one transaction, and deletes it in one call', async () => {
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    await createProject(db, owner.id, workspace.id, { key: 'DEMO', name: 'Real demo', description: '' })
    await createLabel(db, owner.id, workspace.id, { name: 'bug', color: 'warning' })

    const project = await createExampleProject(db, owner.id, workspace.id, 'fr', new Date('2026-11-29T12:00:00Z'))
    expect(project).toMatchObject({ key: 'DEMO2', name: 'Exemple : lancement du site', isExample: true })
    await expect(createExampleProject(db, owner.id, workspace.id, 'en')).rejects.toMatchObject({ status: 409 })

    const tasks = await listTasks(db, owner.id, workspace.id, { projectId: project.id, limit: 100 })
    expect(new Set(tasks.map(task => task.status))).toEqual(new Set(taskStatuses))
    expect(tasks.find(task => task.title === 'Version mobile')).toMatchObject({ parentRef: 'DEMO2-3' })
    expect(tasks.filter(task => task.labelIds.length)).toHaveLength(5)
    expect(await listMilestones(db, owner.id, workspace.id, project.id)).toMatchObject([{ name: 'Lancement public', targetDate: '2026-12-20' }])
    expect(await listCycles(db, owner.id, workspace.id, project.id)).toMatchObject([{ name: 'Sprint 1', startDate: '2026-11-26', endDate: '2026-12-09' }])
    expect((await listLabels(db, owner.id, workspace.id)).map(label => label.name).sort()).toEqual(['Design', 'Docs', 'bug'])
    const created = await listActivity(db, owner.id, workspace.id, { limit: 100 })
    expect(created.filter(entry => entry.entityType === 'task')).toHaveLength(11)

    await expect(deleteExampleProject(db, owner.id, workspace.id, (await listProjects(db, owner.id, workspace.id)).find(p => p.key === 'DEMO')!.id)).rejects.toMatchObject({ status: 409 })
    await addFavorite(db, owner.id, workspace.id, { kind: 'project', itemId: project.id })
    await addFavorite(db, owner.id, workspace.id, { kind: 'task', itemId: tasks[0]!.id })
    await recordRecent(db, owner.id, workspace.id, { kind: 'task', itemId: tasks[0]!.id })
    await deleteExampleProject(db, owner.id, workspace.id, project.id)
    expect((await listProjects(db, owner.id, workspace.id)).map(p => p.key)).toEqual(['DEMO'])
    expect(await listFavorites(db, owner.id, workspace.id)).toEqual([])
    expect(await listRecents(db, owner.id, workspace.id)).toEqual([])
    const [entry] = await listActivity(db, owner.id, workspace.id, { limit: 1 })
    expect(entry).toMatchObject({ entityType: 'project', action: 'deleted', data: { key: 'DEMO2' } })
  })

  it('creates a single example when two clicks race', async () => {
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    const results = await Promise.allSettled([createExampleProject(db, owner.id, workspace.id, 'en'), createExampleProject(db, owner.id, workspace.id, 'en')])
    expect(results.map(result => result.status).sort()).toEqual(['fulfilled', 'rejected'])
    expect(results.find(result => result.status === 'rejected')).toMatchObject({ reason: { status: 409 } })
    expect(await listProjects(db, owner.id, workspace.id)).toHaveLength(1)
  })

  it('rolls the example back when a step fails', async () => {
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    await expect(createExampleProject(db, owner.id, workspace.id, 'en', new Date('invalid'))).rejects.toThrow()
    expect(await listProjects(db, owner.id, workspace.id)).toEqual([])
    expect(await listLabels(db, owner.id, workspace.id)).toEqual([])
  })

  it('checks each step from the data, leaving out the example, and hides the checklist per person', async () => {
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    const admin = await addTestMember(db, workspace.id, 'admin')
    await createExampleProject(db, owner.id, workspace.id, 'en')

    const start = await getOnboarding(db, owner.id, workspace.id)
    expect(start).toMatchObject({ hidden: false, example: { key: 'DEMO' } })
    expect(pending(start.steps)).toEqual(['project', 'task', 'milestone', 'gitlab', 'token'])

    const project = await createProject(db, owner.id, workspace.id, { key: 'WEB', name: 'Web', description: '', kind: 'general' })
    await createTask(db, owner.id, workspace.id, { projectId: project.id, parentId: null, title: 'First', description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: [] })
    await createMilestone(db, owner.id, workspace.id, { projectId: project.id, name: 'Beta', description: '', targetDate: null })
    await createApiToken(db, owner.id, workspace.id, { name: 'Claude', scopes: ['read', 'write'] })
    const steps = (await getOnboarding(db, owner.id, workspace.id)).steps
    expect(steps.map(item => item.step)).not.toContain('gitlab')
    expect(pending(steps)).toEqual([])

    expect((await setOnboardingHidden(db, owner.id, workspace.id, true)).hidden).toBe(true)
    expect((await getOnboarding(db, admin.id, workspace.id)).hidden).toBe(false)
    expect((await setOnboardingHidden(db, owner.id, workspace.id, false)).hidden).toBe(false)
  })

  it('is for owners and admins', async () => {
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    const member = await addTestMember(db, workspace.id, 'member')
    await expect(getOnboarding(db, member.id, workspace.id)).rejects.toMatchObject({ status: 403 })
    await expect(createExampleProject(db, member.id, workspace.id, 'en')).rejects.toMatchObject({ status: 403 })
    const project = await createExampleProject(db, owner.id, workspace.id, 'en')
    await expect(deleteExampleProject(db, member.id, workspace.id, project.id)).rejects.toMatchObject({ status: 403 })
    const stranger = await createTestUser(db)
    await expect(getOnboarding(db, stranger.id, workspace.id)).rejects.toMatchObject({ status: 404 })
  })
})
