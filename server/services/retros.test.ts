import { describe, expect, it } from 'vitest'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { listActivity } from './activity'
import { createCycle } from './planning'
import { createProject, updateProject } from './projects'
import { addRetroCard, createRetroTask, deleteRetroCard, getRetro, setRetroHidden, toggleRetroVote, updateRetroCard } from './retros'
import { getTask, updateTask } from './tasks'

const db = useTestDb()

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'RET', name: 'Retro', description: '' })
  const cycle = await createCycle(db, owner.id, workspace.id, { projectId: project.id, name: 'Sprint 2', startDate: '2026-12-01', endDate: '2026-12-14' })
  return { owner, workspace, project, cycle }
}

describe('retrospectives', () => {
  it('adds cards by column, counts votes and logs the changes', async () => {
    const { owner, workspace, cycle } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    const card = await addRetroCard(db, member.id, workspace.id, cycle.id, { column: 'good', text: 'Fast reviews' })
    await addRetroCard(db, owner.id, workspace.id, cycle.id, { column: 'improve', text: 'Flaky tests' })

    expect(await toggleRetroVote(db, owner.id, workspace.id, card.id)).toEqual({ voted: true })
    await toggleRetroVote(db, member.id, workspace.id, card.id)
    expect(await toggleRetroVote(db, member.id, workspace.id, card.id)).toEqual({ voted: false })

    const retro = await getRetro(db, owner.id, workspace.id, cycle.id)
    expect(retro).toMatchObject({ name: 'Sprint 2', hidden: false, previous: null })
    expect(retro.cards).toMatchObject([
      { column: 'good', text: 'Fast reviews', authorId: member.id, votes: 1, voted: true, taskRef: null },
      { column: 'improve', text: 'Flaky tests', votes: 0, voted: false }
    ])
    const activity = (await listActivity(db, owner.id, workspace.id, { limit: 20 })).filter(entry => entry.entityType === 'retro')
    expect(activity.map(entry => entry.action)).toEqual(['card_added', 'card_added'])
    expect(JSON.stringify(activity)).not.toContain('Fast reviews')
  })

  it('lets the author edit, the author or an admin delete', async () => {
    const { owner, workspace, cycle } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    const other = await addTestMember(db, workspace.id, 'member')
    const card = await addRetroCard(db, member.id, workspace.id, cycle.id, { column: 'good', text: 'Pairing' })

    await expect(updateRetroCard(db, other.id, workspace.id, card.id, { text: 'No' })).rejects.toMatchObject({ status: 403 })
    await updateRetroCard(db, member.id, workspace.id, card.id, { column: 'improve', text: 'More pairing' })
    expect((await getRetro(db, owner.id, workspace.id, cycle.id)).cards).toMatchObject([{ column: 'improve', text: 'More pairing' }])

    await expect(deleteRetroCard(db, other.id, workspace.id, card.id)).rejects.toMatchObject({ status: 403 })
    await deleteRetroCard(db, owner.id, workspace.id, card.id)
    expect((await getRetro(db, owner.id, workspace.id, cycle.id)).cards).toEqual([])
  })

  it('hides the text of the cards of others until revealed', async () => {
    const { owner, workspace, project, cycle } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    await setRetroHidden(db, owner.id, workspace.id, cycle.id, true)
    const card = await addRetroCard(db, member.id, workspace.id, cycle.id, { column: 'action', text: 'Write the runbook' })

    expect((await getRetro(db, member.id, workspace.id, cycle.id)).cards).toMatchObject([{ text: 'Write the runbook' }])
    expect(await getRetro(db, owner.id, workspace.id, cycle.id)).toMatchObject({ hidden: true, cards: [{ id: card.id, text: null }] })
    await expect(createRetroTask(db, owner.id, workspace.id, card.id, { projectId: project.id, assigneeId: null, dueDate: null })).rejects.toMatchObject({ status: 400 })

    await expect(toggleRetroVote(db, owner.id, workspace.id, card.id)).rejects.toMatchObject({ status: 400 })

    await setRetroHidden(db, member.id, workspace.id, cycle.id, false)
    await setRetroHidden(db, member.id, workspace.id, cycle.id, false)
    expect((await getRetro(db, owner.id, workspace.id, cycle.id)).cards).toMatchObject([{ text: 'Write the runbook' }])
    const actions = (await listActivity(db, owner.id, workspace.id, { limit: 20 })).filter(entry => entry.entityType === 'retro').map(entry => entry.action)
    expect(actions).toEqual(['revealed', 'card_added', 'hidden'])
  })

  it('turns an action card into a task once, and recalls it in the next retrospective', async () => {
    const { owner, workspace, project, cycle } = await setup()
    const good = await addRetroCard(db, owner.id, workspace.id, cycle.id, { column: 'good', text: 'Demo went well' })
    const action = await addRetroCard(db, owner.id, workspace.id, cycle.id, { column: 'action', text: 'Write the runbook\nWith the on-call steps' })
    const other = await createProject(db, owner.id, workspace.id, { key: 'OTH', name: 'Other', description: '' })

    await expect(createRetroTask(db, owner.id, workspace.id, good.id, { projectId: project.id, assigneeId: null, dueDate: null })).rejects.toMatchObject({ status: 400 })
    await expect(createRetroTask(db, owner.id, workspace.id, action.id, { projectId: other.id, assigneeId: null, dueDate: null })).rejects.toMatchObject({ status: 400 })

    const linked = await createRetroTask(db, owner.id, workspace.id, action.id, { projectId: project.id, assigneeId: owner.id, dueDate: '2026-12-20' })
    expect(linked.taskRef).toBe('RET-1')
    expect((await getRetro(db, owner.id, workspace.id, cycle.id)).cards[1]).toMatchObject({ hasTask: true, taskRef: 'RET-1', taskStatus: 'todo' })
    expect(await getTask(db, owner.id, workspace.id, linked.taskId)).toMatchObject({ title: 'Write the runbook', description: 'With the on-call steps', assigneeId: owner.id, dueDate: '2026-12-20' })
    await expect(createRetroTask(db, owner.id, workspace.id, action.id, { projectId: project.id, assigneeId: null, dueDate: null })).rejects.toMatchObject({ status: 409 })
    const other2 = await addRetroCard(db, owner.id, workspace.id, cycle.id, { column: 'action', text: 'Rotate on-call' })
    expect((await createRetroTask(db, owner.id, workspace.id, other2.id, { projectId: project.id, assigneeId: null, dueDate: null })).taskRef).toBe('RET-2')

    await updateTask(db, owner.id, workspace.id, linked.taskId, { status: 'done' })
    const next = await createCycle(db, owner.id, workspace.id, { projectId: project.id, name: 'Sprint 3', startDate: '2026-12-15', endDate: '2026-12-28' })
    expect((await getRetro(db, owner.id, workspace.id, next.id)).previous).toMatchObject({
      cycleId: cycle.id,
      name: 'Sprint 2',
      actions: [{ id: action.id, text: 'Write the runbook\nWith the on-call steps', taskRef: 'RET-1', taskStatus: 'done' }, { id: other2.id }]
    })
  })

  it('takes the task in any project for a shared cycle, which guests read without writing', async () => {
    const { owner, workspace, project } = await setup()
    const guest = await addTestMember(db, workspace.id, 'guest')
    const shared = await createCycle(db, owner.id, workspace.id, { projectId: null, name: 'Q1', startDate: '2027-01-01', endDate: '2027-03-31' })
    const action = await addRetroCard(db, owner.id, workspace.id, shared.id, { column: 'action', text: 'Share the roadmap' })

    expect((await createRetroTask(db, owner.id, workspace.id, action.id, { projectId: project.id, assigneeId: null, dueDate: null })).taskRef).toBe('RET-1')
    expect(await getRetro(db, guest.id, workspace.id, shared.id)).toMatchObject({ canEdit: false, cards: [{ text: 'Share the roadmap', hasTask: true, taskRef: null }] })
    await expect(addRetroCard(db, guest.id, workspace.id, shared.id, { column: 'good', text: 'No' })).rejects.toMatchObject({ status: 403 })
  })

  it('refuses the retrospective of a project without cycles', async () => {
    const { owner, workspace, project, cycle } = await setup()
    await updateProject(db, owner.id, workspace.id, project.id, { kind: 'general' })

    await expect(getRetro(db, owner.id, workspace.id, cycle.id)).rejects.toMatchObject({ status: 400 })
    await expect(addRetroCard(db, owner.id, workspace.id, cycle.id, { column: 'good', text: 'No' })).rejects.toMatchObject({ status: 400 })
  })

  it('lets viewers read only, and hides the retrospective of a private project', async () => {
    const { owner, workspace, project, cycle } = await setup()
    const viewer = await addTestMember(db, workspace.id, 'viewer')
    const member = await addTestMember(db, workspace.id, 'member')
    const card = await addRetroCard(db, owner.id, workspace.id, cycle.id, { column: 'good', text: 'Calm sprint' })

    expect(await getRetro(db, viewer.id, workspace.id, cycle.id)).toMatchObject({ canEdit: false, canManage: false, cards: [{ text: 'Calm sprint' }] })
    expect(await getRetro(db, owner.id, workspace.id, cycle.id)).toMatchObject({ canEdit: true, canManage: true })
    await expect(addRetroCard(db, viewer.id, workspace.id, cycle.id, { column: 'good', text: 'No' })).rejects.toMatchObject({ status: 403 })
    await expect(toggleRetroVote(db, viewer.id, workspace.id, card.id)).rejects.toMatchObject({ status: 403 })
    await expect(setRetroHidden(db, viewer.id, workspace.id, cycle.id, true)).rejects.toMatchObject({ status: 403 })

    await updateProject(db, owner.id, workspace.id, project.id, { isPrivate: true })
    await expect(getRetro(db, member.id, workspace.id, cycle.id)).rejects.toMatchObject({ status: 404 })
    expect((await listActivity(db, member.id, workspace.id, { limit: 20 })).some(entry => entry.entityType === 'retro')).toBe(false)
  })

  it('answers 404 for a cycle of another workspace', async () => {
    const { owner, cycle } = await setup()
    const other = await createTestWorkspace(db, owner.id)

    await expect(getRetro(db, owner.id, other.id, cycle.id)).rejects.toMatchObject({ status: 404 })
    await expect(addRetroCard(db, owner.id, other.id, cycle.id, { column: 'good', text: 'There' })).rejects.toMatchObject({ status: 404 })
  })
})
