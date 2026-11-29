import { describe, expect, it } from 'vitest'
import { createDecisionSchema, createRiskSchema, riskCriticality } from '#shared/schemas/registers'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { createMilestone } from './planning'
import { createProject, updateProject } from './projects'
import { createDecision, createRisk, createRiskTask, deleteRisk, listDecisions, listRisks, updateDecision, updateRisk } from './registers'
import { createTask, getTask } from './tasks'

const db = useTestDb()

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'REG', name: 'Register', description: '' })
  return { owner, workspace, project }
}

describe('risk criticality', () => {
  it('multiplies probability and impact', () => {
    expect(riskCriticality({ probability: 'low', impact: 'low' })).toBe('low')
    expect(riskCriticality({ probability: 'low', impact: 'high' })).toBe('medium')
    expect(riskCriticality({ probability: 'medium', impact: 'medium' })).toBe('medium')
    expect(riskCriticality({ probability: 'medium', impact: 'high' })).toBe('high')
    expect(riskCriticality({ probability: 'high', impact: 'high' })).toBe('high')
  })
})

describe('risks', () => {
  it('creates, updates and lists risks with their criticality', async () => {
    const { owner, workspace, project } = await setup()
    const milestone = await createMilestone(db, owner.id, workspace.id, { projectId: project.id, name: 'Beta', description: '', targetDate: null })
    const risk = await createRisk(db, owner.id, workspace.id, createRiskSchema.parse({ projectId: project.id, title: 'Supplier late', probability: 'high', impact: 'high', milestoneId: milestone.id }))
    expect(risk).toMatchObject({ criticality: 'high', status: 'open', milestoneId: milestone.id })

    await updateRisk(db, owner.id, workspace.id, risk.id, { impact: 'low', status: 'mitigated' })
    expect(await listRisks(db, owner.id, workspace.id, project.id)).toMatchObject([{ id: risk.id, criticality: 'medium', status: 'mitigated', mitigationTaskRef: null }])
  })

  it('refuses a milestone of another project and an owner outside the workspace', async () => {
    const { owner, workspace, project } = await setup()
    const other = await createProject(db, owner.id, workspace.id, { key: 'OTH', name: 'Other', description: '' })
    const milestone = await createMilestone(db, owner.id, workspace.id, { projectId: other.id, name: 'Elsewhere', description: '', targetDate: null })
    const stranger = await createTestUser(db)

    await expect(createRisk(db, owner.id, workspace.id, createRiskSchema.parse({ projectId: project.id, title: 'A', milestoneId: milestone.id }))).rejects.toMatchObject({ status: 400 })
    await expect(createRisk(db, owner.id, workspace.id, createRiskSchema.parse({ projectId: project.id, title: 'B', ownerId: stranger.id }))).rejects.toMatchObject({ status: 400 })
  })

  it('turns the mitigation into a task assigned to the owner, once', async () => {
    const { owner, workspace, project } = await setup()
    const empty = await createRisk(db, owner.id, workspace.id, createRiskSchema.parse({ projectId: project.id, title: 'No plan' }))
    await expect(createRiskTask(db, owner.id, workspace.id, empty.id)).rejects.toMatchObject({ status: 400 })

    const risk = await createRisk(db, owner.id, workspace.id, createRiskSchema.parse({
      projectId: project.id, title: 'Key person leaves', probability: 'medium', impact: 'high', ownerId: owner.id, mitigation: 'Write the runbook\nWith the on-call steps', reviewDate: '2026-12-15'
    }))
    const linked = await createRiskTask(db, owner.id, workspace.id, risk.id)
    expect(linked.mitigationTaskRef).toBe('REG-1')
    const task = await getTask(db, owner.id, workspace.id, linked.mitigationTaskId!)
    expect(task).toMatchObject({ title: 'Write the runbook', description: 'With the on-call steps', assigneeId: owner.id, priority: 'high', dueDate: '2026-12-15' })
    await expect(createRiskTask(db, owner.id, workspace.id, risk.id)).rejects.toMatchObject({ status: 409 })
  })

  it('lets viewers read and members write, and hides private projects', async () => {
    const { owner, workspace, project } = await setup()
    const viewer = await addTestMember(db, workspace.id, 'viewer')
    const member = await addTestMember(db, workspace.id, 'member')
    const risk = await createRisk(db, member.id, workspace.id, createRiskSchema.parse({ projectId: project.id, title: 'Scope creep' }))

    expect(await listRisks(db, viewer.id, workspace.id, project.id)).toHaveLength(1)
    await expect(updateRisk(db, viewer.id, workspace.id, risk.id, { title: 'No' })).rejects.toMatchObject({ status: 403 })
    await expect(deleteRisk(db, viewer.id, workspace.id, risk.id)).rejects.toMatchObject({ status: 403 })

    await updateProject(db, owner.id, workspace.id, project.id, { isPrivate: true })
    await expect(listRisks(db, member.id, workspace.id, project.id)).rejects.toMatchObject({ status: 404 })
    await expect(updateRisk(db, member.id, workspace.id, risk.id, { title: 'No' })).rejects.toMatchObject({ status: 404 })
  })

  it('answers 404 for a risk of another workspace', async () => {
    const { owner, workspace, project } = await setup()
    const other = await createTestWorkspace(db, owner.id)
    const risk = await createRisk(db, owner.id, workspace.id, createRiskSchema.parse({ projectId: project.id, title: 'Here' }))

    await expect(updateRisk(db, owner.id, other.id, risk.id, { title: 'There' })).rejects.toMatchObject({ status: 404 })
  })
})

describe('decisions', () => {
  it('links tasks and marks a replaced decision as superseded', async () => {
    const { owner, workspace, project } = await setup()
    const task = await createTask(db, owner.id, workspace.id, { projectId: project.id, parentId: null, title: 'Migrate', description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: [] })
    const first = await createDecision(db, owner.id, workspace.id, createDecisionSchema.parse({ projectId: project.id, title: 'Use MySQL', status: 'accepted', decidedOn: '2026-10-01' }))
    const second = await createDecision(db, owner.id, workspace.id, createDecisionSchema.parse({
      projectId: project.id, title: 'Use PostgreSQL', decision: 'PostgreSQL for LISTEN/NOTIFY', status: 'accepted', decidedOn: '2026-11-20', deciderId: owner.id, taskIds: [task.id]
    }))
    expect(second.tasks).toEqual([{ id: task.id, ref: 'REG-1', title: 'Migrate', status: 'todo' }])

    expect(await updateDecision(db, owner.id, workspace.id, first.id, { supersededById: second.id })).toMatchObject({ status: 'superseded', supersededById: second.id })
    await expect(updateDecision(db, owner.id, workspace.id, second.id, { supersededById: second.id })).rejects.toMatchObject({ status: 400 })
    expect((await listDecisions(db, owner.id, workspace.id, project.id)).map(d => d.title)).toEqual(['Use PostgreSQL', 'Use MySQL'])
  })

  it('refuses tasks of another project', async () => {
    const { owner, workspace, project } = await setup()
    const other = await createProject(db, owner.id, workspace.id, { key: 'OTH', name: 'Other', description: '' })
    const task = await createTask(db, owner.id, workspace.id, { projectId: other.id, parentId: null, title: 'Elsewhere', description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: [] })

    await expect(createDecision(db, owner.id, workspace.id, createDecisionSchema.parse({ projectId: project.id, title: 'X', taskIds: [task.id] }))).rejects.toMatchObject({ status: 400 })
  })
})
