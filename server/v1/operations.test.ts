import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { v1CreateDecisionSchema, v1CreateEpicSchema, v1CreateRiskSchema, v1CreateTaskSchema, v1CreateTodoSchema, v1TaskQuerySchema, v1DecideApprovalSchema, v1RequestApprovalSchema, v1CreateWebhookSchema } from '#shared/schemas/v1'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { activityLog, comments, gitlabItems, gitlabLinks, projects, tasks } from '../db/schema'
import { listComments, updateComment } from '../services/comments'
import { setGuestProjects } from '../services/members'
import * as planning from '../services/planning'
import { getProjectByKey, listProjects as listWorkspaceProjects, updateProject as updateWorkspaceProject } from '../services/projects'
import { getTaskByRef } from '../services/tasks'
import { addComment, markDuplicate, relateTask, unrelateTask, createCycle, createEpic, getEpic, listEpics, updateEpic, createLabel, createMilestone, createProject, createRelease, createTask, createTodo, deleteTask, getRoadmap, getTask, getTaskContext, listDecisions, listMyMergeRequests, listProjects, listRisks, riskToTask, updateDecision, updateRisk, createDecision, createRisk, listTasks, listTodos, me, updateRelease, updateTask, updateTodo, decideTaskApproval, listPendingApprovals, listTaskApprovals, requestTaskApproval, createWebhook, listWebhooks, updateWebhook, type ApiAuth } from './operations'

const db = useTestDb()

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const auth: ApiAuth = { userId: owner.id, workspaceId: workspace.id, role: 'owner', scopes: ['read', 'write'], agent: null }
  await createProject(db, auth, { key: 'BAL', name: 'Balise', description: '', kind: 'development' })
  await createLabel(db, auth, { name: 'bug', color: 'error' })
  return { owner, workspace, auth }
}

describe('api v1', () => {
  it('manages webhooks by project keys', async () => {
    const { auth } = await setup()
    const config = { key: 'a'.repeat(64), allowedHosts: ['127.0.0.1'] }
    const input = v1CreateWebhookSchema.parse({ name: 'n8n', url: 'http://127.0.0.1/hook', events: ['task.created'], projects: ['bal'] })
    const webhook = await createWebhook(db, auth, config, input)
    expect(webhook).toMatchObject({ name: 'n8n', projects: ['BAL'], enabled: true, secret: expect.stringMatching(/^whsec_/) })
    expect(await listWebhooks(db, auth)).toMatchObject([{ id: webhook.id, projects: ['BAL'] }])
    expect(JSON.stringify(await listWebhooks(db, auth))).not.toContain(webhook.secret)
    await expect(createWebhook(db, auth, config, { ...input, projects: ['NOPE'] })).rejects.toMatchObject({ status: 400, message: expect.stringContaining('Unknown project NOPE') })
    await expect(updateWebhook(db, auth, config, webhook.id, { projects: ['NOPE'] })).rejects.toMatchObject({ status: 400 })
    expect(await updateWebhook(db, auth, config, webhook.id, { projects: [] })).toMatchObject({ projects: [] })
  })

  it('keeps the risks and decisions of a project, by email, names and references', async () => {
    const { owner, auth } = await setup()
    await createMilestone(db, auth, 'BAL', { name: 'Beta', description: '', target: null })
    await createTask(db, auth, v1CreateTaskSchema.parse({ project: 'BAL', title: 'Pick a database' }))

    const risk = await createRisk(db, auth, 'BAL', v1CreateRiskSchema.parse({ title: 'Supplier late', probability: 'high', impact: 'medium', owner: 'me', milestone: 'beta', mitigation: 'Order a backup supplier' }))
    expect(risk).toMatchObject({ criticality: 'high', owner: owner.email, milestone: 'Beta', task: null })
    expect(await riskToTask(db, auth, 'BAL', risk.id)).toMatchObject({ task: 'BAL-2' })
    expect(await updateRisk(db, auth, 'BAL', risk.id, { status: 'mitigated', milestone: null })).toMatchObject({ status: 'mitigated', milestone: null, task: 'BAL-2' })
    expect(await listRisks(db, auth, 'BAL')).toHaveLength(1)

    const decision = await createDecision(db, auth, 'BAL', v1CreateDecisionSchema.parse({ title: 'Use PostgreSQL', status: 'accepted', date: '2026-11-20', decider: owner.email, tasks: ['bal-1'] }))
    expect(decision).toMatchObject({ decider: owner.email, tasks: ['BAL-1'], supersededBy: null })
    const next = await createDecision(db, auth, 'BAL', v1CreateDecisionSchema.parse({ title: 'Use PostgreSQL 17' }))
    expect(await updateDecision(db, auth, 'BAL', decision.id, { supersededBy: next.id })).toMatchObject({ status: 'superseded', supersededBy: next.id })
    expect((await listDecisions(db, auth, 'BAL')).map(d => d.title)).toEqual(['Use PostgreSQL', 'Use PostgreSQL 17'])
  })

  it('asks for an approval and decides it by email and reference', async () => {
    const { workspace, auth } = await setup()
    const reviewer = await addTestMember(db, workspace.id, 'member')
    const reviewerAuth: ApiAuth = { userId: reviewer.id, workspaceId: workspace.id, role: 'member', scopes: ['read', 'write'], agent: null }
    await createTask(db, auth, v1CreateTaskSchema.parse({ project: 'BAL', title: 'Spec' }))

    expect(await requestTaskApproval(db, auth, 'bal-1', v1RequestApprovalSchema.parse({ approvers: [reviewer.email], message: 'OK?' }))).toMatchObject({
      status: 'pending', mode: 'all', message: 'OK?', approvers: [{ email: reviewer.email, decision: null }]
    })
    expect(await listPendingApprovals(db, reviewerAuth)).toMatchObject([{ ref: 'BAL-1', title: 'Spec', message: 'OK?' }])
    await expect(updateTask(db, auth, 'BAL-1', { status: 'done' })).rejects.toMatchObject({ status: 409 })
    expect(await decideTaskApproval(db, reviewerAuth, 'BAL-1', v1DecideApprovalSchema.parse({ decision: 'approved' }))).toMatchObject({ status: 'approved', approvers: [{ decision: 'approved', decided: expect.any(String) }] })
    await expect(decideTaskApproval(db, reviewerAuth, 'BAL-1', v1DecideApprovalSchema.parse({ decision: 'approved' }))).rejects.toMatchObject({ status: 409 })
    expect(await listTaskApprovals(db, auth, 'BAL-1')).toHaveLength(1)
    expect(await updateTask(db, auth, 'BAL-1', { status: 'done' })).toMatchObject({ status: 'done' })
  })

  it('lists projects with their lead and indicators', async () => {
    const { owner, workspace, auth } = await setup()
    const [project] = await listWorkspaceProjects(db, owner.id, workspace.id)
    await updateWorkspaceProject(db, owner.id, workspace.id, project!.id, { leadId: owner.id })
    await createTask(db, auth, v1CreateTaskSchema.parse({ project: 'BAL', title: 'Late', due: '2020-01-01' }))
    await createMilestone(db, auth, 'BAL', { name: 'Beta', description: '', target: '2099-01-01' })

    expect(await listProjects(db, auth)).toEqual([{
      key: 'BAL',
      name: 'Balise',
      description: '',
      kind: 'development',
      archived: false,
      lead: owner.email,
      done: 0,
      total: 1,
      overdue: 1,
      health: null,
      next: { kind: 'milestone', name: 'Beta', date: '2099-01-01' },
      lastActivity: expect.any(String)
    }])
  })

  it('creates a task from a quick line, with names checked in the workspace', async () => {
    const { workspace, auth } = await setup()
    const paul = await addTestMember(db, workspace.id, 'member')
    await createMilestone(db, auth, 'BAL', { name: 'Beta 1', description: '', target: null })
    await createLabel(db, auth, { name: 'Needs review', color: 'info' })

    const created = await createTask(db, auth, v1CreateTaskSchema.parse({ project: 'BAL', quick: `Fix the login 2026-12-24 @${paul.email} #bug !p2 ^beta-1`, labels: ['Needs review'] }))
    expect(created).toMatchObject({ title: 'Fix the login', assignee: paul.email, due: '2026-12-24', priority: 'high', milestone: 'Beta 1', labels: expect.arrayContaining(['bug', 'Needs review']) })

    const today = new Date().toISOString().slice(0, 10)
    expect(await createTask(db, auth, v1CreateTaskSchema.parse({ project: 'BAL', quick: 'Ship today @me', timeZone: 'UTC' }))).toMatchObject({ title: 'Ship', due: today })

    await expect(createTask(db, auth, v1CreateTaskSchema.parse({ project: 'BAL', quick: 'Fix #nope @nobody' }))).rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining('@nobody, #nope') })
    await expect(createTask(db, auth, v1CreateTaskSchema.parse({ project: 'BAL', quick: '#bug demain' }))).rejects.toMatchObject({ statusCode: 400, message: 'The quick text leaves no title' })
    await createProject(db, auth, { key: 'SEC', name: 'Secret', description: '', kind: 'general' })
    const secret = (await listWorkspaceProjects(db, auth.userId, workspace.id)).find(project => project.key === 'SEC')!
    await updateWorkspaceProject(db, auth.userId, workspace.id, secret.id, { isPrivate: true })
    await expect(createTask(db, auth, v1CreateTaskSchema.parse({ project: 'SEC', quick: `Plan @${paul.email}` }))).rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining(`@${paul.email} in quick`) })
    expect(await createTask(db, auth, v1CreateTaskSchema.parse({ project: 'SEC', quick: 'Plan @me' }))).toMatchObject({ title: 'Plan', assignee: expect.any(String) })

    expect(v1CreateTaskSchema.safeParse({ project: 'BAL' }).success).toBe(false)
    expect(v1CreateTaskSchema.safeParse({ project: 'BAL', quick: 'Task', timeZone: 'Mars/Olympus' }).success).toBe(false)
  })

  it('creates and reads tasks with references, emails and label names', async () => {
    const { owner, auth } = await setup()

    const created = await createTask(db, auth, v1CreateTaskSchema.parse({ project: 'bal', title: 'Fix login', assignee: 'me', labels: ['Bug'], due: '2026-12-24' }))
    expect(created).toEqual({
      ref: 'BAL-1',
      parent: null,
      title: 'Fix login',
      status: 'todo',
      priority: 'none',
      assignee: owner.email,
      due: '2026-12-24',
      repeat: null,
      labels: ['bug'],
      milestone: null,
      cycle: null,
      epic: null,
      releases: [],
      blockedBy: [],
      updated: expect.any(String),
      description: '',
      subtasks: [],
      blocks: [],
      comments: [],
      commentCount: 0,
      gitlab: [],
      issue: null,
      related: [],
      duplicateOf: null,
      duplicates: []
    })

    await updateTask(db, auth, 'BAL-1', { status: 'done', assignee: null })
    await addComment(db, auth, 'BAL-1', 'Done in !42')
    const task = await getTask(db, auth, 'bal-1')
    expect(task).toMatchObject({ status: 'done', assignee: null, labels: ['bug'], comments: [{ body: 'Done in !42', author: 'Test' }] })

    expect((await listTasks(db, auth, v1TaskQuerySchema.parse({ status: 'todo,in_progress' }))).tasks).toEqual([])
    expect((await listTasks(db, auth, v1TaskQuerySchema.parse({ project: 'BAL', label: 'bug' }))).tasks.map(t => t.ref)).toEqual(['BAL-1'])
  })

  it('answers only what changed since a previous read, in the projects the reader may see', async () => {
    const { owner, workspace, auth } = await setup()
    await createProject(db, auth, { key: 'HID', name: 'Hidden', description: '', kind: 'development' })
    await createTask(db, auth, v1CreateTaskSchema.parse({ project: 'HID', title: 'Secret' }))
    await createTask(db, auth, v1CreateTaskSchema.parse({ project: 'HID', title: 'Secret, deleted' }))
    for (const title of ['Commented', 'Edited', 'Related', 'Untouched', 'Comment edited', 'Merge request', 'Deleted']) {
      await createTask(db, auth, v1CreateTaskSchema.parse({ project: 'BAL', title }))
    }
    await addComment(db, auth, 'BAL-1', 'Seen')
    for (let i = 0; i < 11; i++) {
      await addComment(db, auth, 'BAL-5', `Comment ${i}`)
    }
    const guest = await addTestMember(db, workspace.id, 'guest')
    const bal = await getProjectByKey(db, owner.id, workspace.id, 'BAL')
    await setGuestProjects(db, owner.id, workspace.id, guest.id, [bal.id])
    const guestAuth: ApiAuth = { userId: guest.id, workspaceId: workspace.id, role: 'guest', scopes: ['read'], agent: null }
    const past = new Date(Date.now() - 3_600_000)
    await db.update(tasks).set({ updatedAt: past }).where(eq(tasks.workspaceId, workspace.id))
    await db.update(comments).set({ updatedAt: past }).where(eq(comments.workspaceId, workspace.id))
    await db.update(activityLog).set({ createdAt: past }).where(eq(activityLog.workspaceId, workspace.id))
    const since = new Date(Date.now() - 1_800_000).toISOString()

    const { at } = await listTasks(db, auth, v1TaskQuerySchema.parse({ project: 'BAL' }))
    expect(at).toMatch(/:\d{2}Z$/)
    expect(Date.now() - Date.parse(at)).toBeGreaterThanOrEqual(60_000)
    expect(await listTasks(db, auth, v1TaskQuerySchema.parse({ since }))).toEqual({ tasks: [], next: null, deleted: [], at: expect.any(String), unchanged: true })
    expect((await listTasks(db, auth, v1TaskQuerySchema.parse({ since, cursor: '50' }))).unchanged).toBeUndefined()
    expect(await getTaskContext(db, auth, 'BAL-1', { since })).toEqual({ ref: 'BAL-1', at: expect.any(String), unchanged: true })

    await addComment(db, auth, 'BAL-1', 'New')
    await updateTask(db, auth, 'BAL-2', { status: 'in_progress' })
    await relateTask(db, auth, 'BAL-3', 'BAL-4')
    const edited = await getTaskByRef(db, owner.id, workspace.id, 'BAL-5')
    const [first] = await listComments(db, owner.id, workspace.id, edited.id)
    await updateComment(db, owner.id, workspace.id, edited.id, first!.id, 'Comment 0, fixed')
    const [link] = await db.insert(gitlabLinks).values({ workspaceId: workspace.id, projectId: bal.id, gitlabProjectId: 1, path: 'g/p', webUrl: 'https://gitlab.example.com/g/p' }).returning()
    const merged = await getTaskByRef(db, owner.id, workspace.id, 'BAL-6')
    await db.insert(gitlabItems).values({ workspaceId: workspace.id, linkId: link!.id, kind: 'merge_request', externalId: '7', title: 'MR', state: 'opened', url: 'https://gitlab.example.com/g/p/-/merge_requests/7', taskId: merged.id, updatedAt: new Date() })
    await updateTask(db, auth, 'HID-1', { status: 'done' })
    await deleteTask(db, auth, 'BAL-7')
    await deleteTask(db, auth, 'HID-2')

    const changed = await listTasks(db, auth, v1TaskQuerySchema.parse({ project: 'BAL', since, fields: 'status' }))
    expect(changed.tasks).toEqual([{ ref: 'BAL-1', status: 'todo' }, { ref: 'BAL-2', status: 'in_progress' }, { ref: 'BAL-3', status: 'todo' }, { ref: 'BAL-5', status: 'todo' }, { ref: 'BAL-6', status: 'todo' }])
    expect(changed).toMatchObject({ deleted: ['BAL-7'], unchanged: undefined })
    expect((await listTasks(db, auth, v1TaskQuerySchema.parse({ since, status: 'done' })))).toMatchObject({ tasks: [{ ref: 'HID-1' }], deleted: ['BAL-7', 'HID-2'] })
    expect((await listTasks(db, auth, v1TaskQuerySchema.parse({ since, cursor: '50' }))).deleted).toEqual([])
    expect(await getTaskContext(db, auth, 'BAL-1', { since })).toMatchObject({ comments: [{ body: 'New' }], commentCount: 2 })
    expect(await getTaskContext(db, auth, 'BAL-5', { since })).toMatchObject({ comments: [{ body: 'Comment 0, fixed' }], commentCount: 11 })
    expect(await getTaskContext(db, auth, 'BAL-6', { since })).toMatchObject({ gitlab: [{ id: '7' }] })
    expect(await getTaskContext(db, auth, 'BAL-4', { since })).toMatchObject({ unchanged: true })
    expect(await getTaskContext(db, auth, 'BAL-4')).toMatchObject({ ref: 'BAL-4', title: 'Untouched', at: expect.any(String) })

    const seen = await listTasks(db, guestAuth, v1TaskQuerySchema.parse({ since }))
    expect(seen.tasks.map(task => task.ref)).toEqual(['BAL-1', 'BAL-2', 'BAL-3', 'BAL-5', 'BAL-6'])
    expect(seen.deleted).toEqual(['BAL-7'])
    await expect(getTaskContext(db, guestAuth, 'HID-1', { since })).rejects.toMatchObject({ status: 404 })
    expect(v1TaskQuerySchema.safeParse({ since: 'yesterday' }).success).toBe(false)

    await db.update(projects).set({ key: 'BLS' }).where(eq(projects.id, bal.id))
    expect((await listTasks(db, auth, v1TaskQuerySchema.parse({ project: 'BLS', since }))).deleted).toEqual(['BAL-7'])
    await db.insert(activityLog).values(Array.from({ length: 100 }, (_, i) => ({ workspaceId: workspace.id, actorId: owner.id, entityType: 'task', entityId: crypto.randomUUID(), action: 'deleted', data: { ref: `BLS-${100 + i}`, projectId: bal.id } })))
    const truncated = await listTasks(db, auth, v1TaskQuerySchema.parse({ project: 'BLS', since }))
    expect(truncated).toMatchObject({ deleted: expect.arrayContaining(['BAL-7']), deletedTruncated: true })
    expect(truncated.deleted).toHaveLength(100)
    expect((await listTasks(db, auth, v1TaskQuerySchema.parse({ project: 'HID', since }))).deletedTruncated).toBeUndefined()
  })

  it('groups tasks in epics of their project, by id or title', async () => {
    const { auth } = await setup()
    const launch = await createEpic(db, auth, 'BAL', v1CreateEpicSchema.parse({ title: 'Launch' }))
    await createEpic(db, auth, 'BAL', v1CreateEpicSchema.parse({ title: 'Docs', parent: 'launch' }))
    await createTask(db, auth, v1CreateTaskSchema.parse({ project: 'BAL', title: 'Landing page', epic: launch.id }))
    const task = await createTask(db, auth, v1CreateTaskSchema.parse({ project: 'BAL', title: 'Guide' }))
    expect((await updateTask(db, auth, task.ref, { epic: 'Docs', status: 'done' })).epic).toBe('Docs')

    expect(await getEpic(db, auth, 'BAL', 'LAUNCH')).toMatchObject({ title: 'Launch', parent: null, epics: ['Docs'], tasks: [{ ref: 'BAL-1' }], done: 1, total: 2 })
    expect(await listEpics(db, auth, 'bal')).toEqual([
      expect.objectContaining({ title: 'Launch', done: 1, total: 2 }),
      expect.objectContaining({ title: 'Docs', parent: 'Launch', done: 1, total: 1 })
    ])
    expect(await updateEpic(db, auth, 'BAL', 'Docs', { parent: null, status: 'done' })).toMatchObject({ parent: null, status: 'done' })

    await createEpic(db, auth, 'BAL', v1CreateEpicSchema.parse({ title: 'docs' }))
    await expect(updateTask(db, auth, task.ref, { epic: 'Docs' })).rejects.toMatchObject({ status: 400, message: expect.stringContaining('use an id') })
    await expect(getEpic(db, auth, 'BAL', 'Nope')).rejects.toMatchObject({ status: 404 })
  })

  it('relates tasks and marks duplicates by reference', async () => {
    const { auth } = await setup()
    await createTask(db, auth, v1CreateTaskSchema.parse({ project: 'BAL', title: 'Original' }))
    await createTask(db, auth, v1CreateTaskSchema.parse({ project: 'BAL', title: 'Copy' }))
    await createTask(db, auth, v1CreateTaskSchema.parse({ project: 'BAL', title: 'Neighbour' }))

    expect((await relateTask(db, auth, 'BAL-3', 'bal-1')).related).toEqual(['BAL-1'])
    expect(await markDuplicate(db, auth, 'BAL-2', 'BAL-1')).toMatchObject({ status: 'canceled', duplicateOf: 'BAL-1' })
    expect(await getTask(db, auth, 'BAL-1')).toMatchObject({ related: ['BAL-3'], duplicates: ['BAL-2'] })
    expect((await unrelateTask(db, auth, 'BAL-1', 'BAL-3')).related).toEqual([])
  })

  it('creates subtasks by parent reference', async () => {
    const { auth } = await setup()
    await createTask(db, auth, v1CreateTaskSchema.parse({ project: 'BAL', title: 'Parent' }))
    const child = await createTask(db, auth, v1CreateTaskSchema.parse({ project: 'BAL', title: 'Child', parent: 'bal-1' }))

    expect(child.parent).toBe('BAL-1')
    expect(await getTask(db, auth, 'BAL-1')).toMatchObject({ subtasks: [{ ref: 'BAL-2', title: 'Child', status: 'todo' }] })
    expect((await listTasks(db, auth, v1TaskQuerySchema.parse({ parent: 'BAL-1' }))).tasks.map(t => t.ref)).toEqual(['BAL-2'])
    expect(await updateTask(db, auth, 'BAL-2', { parent: null })).toMatchObject({ parent: null })
    expect(await updateTask(db, auth, 'BAL-2', { blockedBy: ['bal-1'] })).toMatchObject({ blockedBy: ['BAL-1'] })
    expect(await getTask(db, auth, 'BAL-1')).toMatchObject({ blocks: ['BAL-2'] })
  })

  it('plans tasks with milestones, cycles and releases by name', async () => {
    const { auth } = await setup()
    await createMilestone(db, auth, 'BAL', { name: 'MVP', description: '', target: '2026-12-31' })
    await createCycle(db, auth, 'BAL', { name: 'Sprint 1', start: '2026-12-01', end: '2026-12-14' })
    await createRelease(db, auth, 'BAL', { name: 'v1.0.0', description: '', target: null })

    await createTask(db, auth, v1CreateTaskSchema.parse({ project: 'BAL', title: 'Ship', milestone: 'mvp', cycle: 'Sprint 1', releases: ['v1.0.0'] }))
    expect(await getTask(db, auth, 'BAL-1')).toMatchObject({ milestone: 'MVP', cycle: 'Sprint 1', releases: ['v1.0.0'] })
    expect((await listTasks(db, auth, v1TaskQuerySchema.parse({ project: 'BAL', release: 'v1.0.0' }))).tasks).toHaveLength(1)
    await expect(listTasks(db, auth, v1TaskQuerySchema.parse({ release: 'v1.0.0' }))).rejects.toMatchObject({ status: 400 })
    await expect(updateTask(db, auth, 'BAL-1', { milestone: 'Nope' })).rejects.toMatchObject({ status: 400, message: expect.stringContaining('Available: MVP') })

    await updateTask(db, auth, 'BAL-1', { status: 'done' })
    await updateRelease(db, auth, 'BAL', 'v1.0.0', { released: true })
    expect(await getRoadmap(db, auth, 'BAL')).toMatchObject({
      milestones: [{ name: 'MVP', target: '2026-12-31', closed: false, done: 1, total: 1 }],
      cycles: [{ name: 'Sprint 1', start: '2026-12-01', end: '2026-12-14', shared: false, done: 1, total: 1 }],
      releases: [{ name: 'v1.0.0', released: expect.any(String), done: 1, total: 1 }]
    })
  })

  it('uses workspace cycles from any project', async () => {
    const { auth } = await setup()
    await planning.createCycle(db, auth.userId, auth.workspaceId, { projectId: null, name: 'Q1', startDate: '2027-01-01', endDate: '2027-03-31' })

    await createTask(db, auth, v1CreateTaskSchema.parse({ project: 'BAL', title: 'Plan', cycle: 'q1' }))
    expect(await getTask(db, auth, 'BAL-1')).toMatchObject({ cycle: 'Q1' })
    expect((await getRoadmap(db, auth, 'BAL')).cycles).toEqual([{ name: 'Q1', start: '2027-01-01', end: '2027-03-31', shared: true, done: 0, total: 1 }])
  })

  it('explains unknown members and labels', async () => {
    const { auth } = await setup()

    await expect(createTask(db, auth, v1CreateTaskSchema.parse({ project: 'BAL', title: 'x', assignee: 'nobody@test.local' }))).rejects.toMatchObject({ status: 400, message: expect.stringContaining('Members:') })
    await expect(createTask(db, auth, v1CreateTaskSchema.parse({ project: 'BAL', title: 'x', labels: ['nope'] }))).rejects.toMatchObject({ status: 400, message: expect.stringContaining('Labels: bug') })
  })

  it('applies the role of the token owner', async () => {
    const { workspace } = await setup()
    const viewer = await addTestMember(db, workspace.id, 'viewer')
    const auth: ApiAuth = { userId: viewer.id, workspaceId: workspace.id, role: 'viewer', scopes: ['read', 'write'], agent: null }

    expect(await me(db, auth)).toEqual({ workspace: 'Test', user: viewer.email, role: 'viewer', scopes: ['read', 'write'], agent: null, owner: null })
    await expect(createTask(db, auth, v1CreateTaskSchema.parse({ project: 'BAL', title: 'x' }))).rejects.toMatchObject({ status: 403 })
  })

  it('manages the personal to-dos of the token owner', async () => {
    const { auth } = await setup()

    const todo = await createTodo(db, auth, v1CreateTodoSchema.parse({ title: 'Renew the domain', due: '2026-12-15' }))
    expect(todo).toEqual({ id: expect.any(String), title: 'Renew the domain', notes: '', due: '2026-12-15', done: false })
    expect(await updateTodo(db, auth, todo.id, { done: true })).toMatchObject({ done: true, due: '2026-12-15' })
    expect(await listTodos(db, auth, false)).toEqual([])
    expect(await listTodos(db, auth, true)).toMatchObject([{ title: 'Renew the domain', done: true }])
  })

  it('asks for a linked GitLab account before listing merge requests', async () => {
    const { auth } = await setup()
    await expect(listMyMergeRequests(db, auth)).rejects.toMatchObject({ status: 400, message: 'Link your GitLab account in your Balise profile first' })
  })
})
