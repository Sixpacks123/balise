import { and, eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import type { CreateTaskInput } from '#shared/schemas/tasks'
import { decideApprovalSchema, requestApprovalSchema } from '#shared/schemas/approvals'
import { notifications } from '../db/schema'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { approvalOutcome, cancelApproval, decideApproval, listApprovals, listPendingApprovals, requestApproval } from './approvals'
import { listActivity } from './activity'
import { setGuestProjects } from './members'
import { getOverview } from './overview'
import { createProject } from './projects'
import { createStatus, deleteStatus, listStatuses, updateStatus } from './statuses'
import { createTask, getTask, updateTask, updateTasks } from './tasks'

const db = useTestDb()

const blank: Omit<CreateTaskInput, 'projectId' | 'title'> = { parentId: null, description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: [] }

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'WEB', name: 'Web', description: '' })
  const task = await createTask(db, owner.id, workspace.id, { ...blank, projectId: project.id, title: 'Homepage mockup', description: 'v1' })
  const member = await addTestMember(db, workspace.id, 'member')
  const guest = await addTestMember(db, workspace.id, 'guest')
  await setGuestProjects(db, owner.id, workspace.id, guest.id, [project.id])
  return { owner, workspace, project, task, member, guest }
}

const ask = (reviewerIds: string[], fields: Partial<{ mode: 'all' | 'any', restartOnChange: boolean, message: string }> = {}) => requestApprovalSchema.parse({ reviewerIds, ...fields })
const approve = decideApprovalSchema.parse({ decision: 'approved' })

describe('approvals', () => {
  it('works out the outcome of each mode', () => {
    expect(approvalOutcome('all', ['approved', null])).toBe('pending')
    expect(approvalOutcome('all', ['approved', 'approved'])).toBe('approved')
    expect(approvalOutcome('all', ['approved', 'rejected'])).toBe('rejected')
    expect(approvalOutcome('any', [null, 'approved'])).toBe('approved')
    expect(approvalOutcome('any', ['rejected', null])).toBe('pending')
    expect(approvalOutcome('any', ['rejected', 'rejected'])).toBe('rejected')
    expect(decideApprovalSchema.safeParse({ decision: 'rejected', comment: ' ' }).success).toBe(false)
  })

  it('lets a guest approve, notifies both sides and frees the task to be done', async () => {
    const { owner, workspace, task, member, guest } = await setup()
    const [approval] = await requestApproval(db, owner.id, workspace.id, task.id, ask([guest.id, member.id], { message: 'Is the layout fine?' }))
    expect(approval).toMatchObject({ status: 'pending', mode: 'all', message: 'Is the layout fine?', reviewers: [expect.objectContaining({ decision: null }), expect.objectContaining({ decision: null })] })
    expect((await getTask(db, owner.id, workspace.id, task.id)).approval).toBe('pending')
    expect(await listPendingApprovals(db, guest.id, workspace.id)).toMatchObject([{ ref: 'WEB-1', message: 'Is the layout fine?' }])
    expect((await getOverview(db, guest.id)).approvals).toMatchObject([{ ref: 'WEB-1', workspaceId: workspace.id }])
    const asked = await db.select({ userId: notifications.userId }).from(notifications).where(and(eq(notifications.taskId, task.id), eq(notifications.kind, 'approval_requested')))
    expect(asked.map(row => row.userId).sort()).toEqual([guest.id, member.id].sort())

    await expect(updateTask(db, member.id, workspace.id, task.id, { status: 'done' })).rejects.toMatchObject({ status: 409 })
    await expect(updateTasks(db, owner.id, workspace.id, { taskIds: [task.id], status: 'done', addLabelIds: [], removeLabelIds: [] })).rejects.toMatchObject({ status: 409 })

    await decideApproval(db, guest.id, workspace.id, approval!.id, approve)
    await expect(decideApproval(db, guest.id, workspace.id, approval!.id, approve)).rejects.toMatchObject({ status: 403 })
    await expect(decideApproval(db, owner.id, workspace.id, approval!.id, approve)).rejects.toMatchObject({ status: 403 })
    const [done] = await decideApproval(db, member.id, workspace.id, approval!.id, approve)
    expect(done).toMatchObject({ status: 'approved', resolvedAt: expect.any(Date) })
    await expect(decideApproval(db, member.id, workspace.id, approval!.id, approve)).rejects.toMatchObject({ status: 409 })

    const decided = await db.select({ key: notifications.key }).from(notifications).where(and(eq(notifications.userId, owner.id), eq(notifications.kind, 'approval_decided')))
    expect(decided).toHaveLength(2)
    expect(await updateTask(db, member.id, workspace.id, task.id, { status: 'done' })).toMatchObject({ status: 'done', approval: 'approved' })
  })

  it('blocks done after a rejection, unless a project admin overrides it, which the activity records', async () => {
    const { owner, workspace, task, member, guest } = await setup()
    const [approval] = await requestApproval(db, member.id, workspace.id, task.id, ask([guest.id]))
    const [rejected] = await decideApproval(db, guest.id, workspace.id, approval!.id, decideApprovalSchema.parse({ decision: 'rejected', comment: 'Logo too small' }))
    expect(rejected).toMatchObject({ status: 'rejected', reviewers: [{ name: 'Test', decision: 'rejected', comment: 'Logo too small' }] })

    await expect(updateTask(db, member.id, workspace.id, task.id, { status: 'done' })).rejects.toMatchObject({ status: 409 })
    await expect(updateTask(db, member.id, workspace.id, task.id, { status: 'done', overrideApproval: true })).rejects.toMatchObject({ status: 403 })
    await updateTask(db, owner.id, workspace.id, task.id, { status: 'done', overrideApproval: true })
    const [entry] = await listActivity(db, owner.id, workspace.id, { taskId: task.id, limit: 1 })
    expect(entry).toMatchObject({ action: 'updated', data: { status: 'done', approvalOverridden: true } })
  })

  it('blocks a custom status of the done category too, one by one or in bulk', async () => {
    const { owner, workspace, project, task, member, guest } = await setup()
    await requestApproval(db, member.id, workspace.id, task.id, ask([guest.id]))
    const shipped = await createStatus(db, owner.id, workspace.id, project.id, { name: 'Shipped', category: 'done', color: 'success' })

    await expect(updateTask(db, member.id, workspace.id, task.id, { statusId: shipped.id })).rejects.toMatchObject({ status: 409 })
    await expect(updateTasks(db, member.id, workspace.id, { taskIds: [task.id], addLabelIds: [], removeLabelIds: [], statusId: shipped.id })).rejects.toMatchObject({ status: 409 })
  })

  it('blocks canceled when the project has no canceled status and falls back to done', async () => {
    const { owner, workspace, project, task, member, guest } = await setup()
    await requestApproval(db, member.id, workspace.id, task.id, ask([guest.id]))
    const canceled = (await listStatuses(db, owner.id, workspace.id, project.id)).find(status => status.category === 'canceled')!
    await deleteStatus(db, owner.id, workspace.id, project.id, canceled.id)

    await expect(updateTask(db, member.id, workspace.id, task.id, { status: 'canceled' })).rejects.toMatchObject({ status: 409 })
    await expect(updateTasks(db, member.id, workspace.id, { taskIds: [task.id], addLabelIds: [], removeLabelIds: [], status: 'canceled' })).rejects.toMatchObject({ status: 409 })
    expect((await getTask(db, owner.id, workspace.id, task.id)).status).toBe('todo')
  })

  it('keeps tasks waiting for approval out of done when their status moves to done', async () => {
    const { owner, workspace, project, task, member, guest } = await setup()
    await requestApproval(db, member.id, workspace.id, task.id, ask([guest.id]))
    const statuses = await listStatuses(db, owner.id, workspace.id, project.id)
    const qa = await createStatus(db, owner.id, workspace.id, project.id, { name: 'QA', category: 'in_review' })
    await updateTask(db, owner.id, workspace.id, task.id, { statusId: qa.id })

    await expect(updateStatus(db, owner.id, workspace.id, project.id, qa.id, { category: 'done' })).rejects.toMatchObject({ status: 409, message: expect.stringContaining('WEB-1') })
    const done = statuses.find(status => status.category === 'done')!
    await expect(deleteStatus(db, owner.id, workspace.id, project.id, qa.id, done.id)).rejects.toMatchObject({ status: 409 })
    expect(await getTask(db, owner.id, workspace.id, task.id)).toMatchObject({ status: 'in_review', statusId: qa.id })
  })

  it('asks again after a change of the description when the request says so', async () => {
    const { owner, workspace, task, member } = await setup()
    const [first] = await requestApproval(db, owner.id, workspace.id, task.id, ask([member.id], { restartOnChange: true }))
    await decideApproval(db, member.id, workspace.id, first!.id, approve)
    await updateTask(db, owner.id, workspace.id, task.id, { title: 'Homepage mockup, final' })
    expect((await getTask(db, owner.id, workspace.id, task.id)).approval).toBe('approved')

    await updateTask(db, owner.id, workspace.id, task.id, { description: 'v2' })
    const history = await listApprovals(db, owner.id, workspace.id, task.id)
    expect(history.map(item => item.status)).toEqual(['pending', 'outdated'])
    expect(history[0]).toMatchObject({ requestedById: owner.id, restartOnChange: true, reviewers: [{ userId: member.id, decision: null }] })
    expect(history[1]!.reviewers).toMatchObject([{ decision: 'approved' }])
  })

  it('checks who asks, who approves and who cancels', async () => {
    const { owner, workspace, project, task, member, guest } = await setup()
    const outsider = await addTestMember(db, workspace.id, 'guest')
    await expect(requestApproval(db, guest.id, workspace.id, task.id, ask([member.id]))).rejects.toMatchObject({ status: 403 })
    await expect(requestApproval(db, owner.id, workspace.id, task.id, ask([outsider.id]))).rejects.toMatchObject({ status: 400 })
    await expect(requestApproval(db, owner.id, workspace.id, task.id, ask([owner.id]))).rejects.toMatchObject({ status: 400 })

    const [approval] = await requestApproval(db, member.id, workspace.id, task.id, ask([guest.id], { mode: 'any' }))
    await expect(requestApproval(db, owner.id, workspace.id, task.id, ask([guest.id]))).rejects.toMatchObject({ status: 409 })
    const other = await createTask(db, owner.id, workspace.id, { ...blank, projectId: project.id, title: 'Other' })
    const [mine] = await requestApproval(db, owner.id, workspace.id, other.id, ask([guest.id]))
    await expect(cancelApproval(db, member.id, workspace.id, mine!.id)).rejects.toMatchObject({ status: 403 })
    expect((await cancelApproval(db, owner.id, workspace.id, approval!.id))[0]).toMatchObject({ status: 'canceled' })
    expect((await getTask(db, owner.id, workspace.id, task.id)).approval).toBeNull()
    await expect(decideApproval(db, guest.id, workspace.id, approval!.id, approve)).rejects.toMatchObject({ status: 409 })

    const stranger = await createTestUser(db)
    const elsewhere = await createTestWorkspace(db, stranger.id)
    await expect(listApprovals(db, stranger.id, elsewhere.id, task.id)).rejects.toMatchObject({ status: 404 })
    await expect(decideApproval(db, stranger.id, elsewhere.id, mine!.id, approve)).rejects.toMatchObject({ status: 404 })
  })
})
