import { randomInt } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { gitlabWebhookSchema } from '#shared/schemas/gitlab'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { activityLog, gitlabTaskIssues, labels, milestones, users } from '../db/schema'
import { createGitlabClient, handleWebhook, linkProject } from './gitlab'
import { branchName, createTaskMergeRequest, setFollowMergeRequests } from './gitlab-merge-requests'
import { publishGitlabRelease } from './gitlab-releases'
import { createTaskIssue, getTaskIssue, refreshRemoteIssue, importIssue, linkTaskIssue, mergeIssue, pushPending, setSyncMode, unlinkTaskIssue } from './gitlab-issues'
import { createProject } from './projects'
import { createLabel } from './labels'
import { createMilestone, createRelease, listReleases } from './planning'
import { addComment, deleteComment, listComments, updateComment } from './comments'
import { createTask, getTask, updateTask } from './tasks'
import { claimGitlabAccount, linkGitlabAccount } from './users'

const db = useTestDb()
const TOKEN = 'glpat-secret-token'
const client = createGitlabClient({ url: 'https://gitlab.test', token: TOKEN })

type Note = { id: number, body: string, system: boolean, created_at: string, author: { id: number, username: string } }
type MergeRequest = { iid: number, title: string, description: string, state: string, draft: boolean, web_url: string, source_branch: string, target_branch: string, updated_at: string, author: null }
type Issue = { iid: number, title: string, description: string | null, state: string, web_url: string, due_date: string | null, updated_at: string, author: null, assignees: { id: number }[], labels: string[], milestone: { id: number, title: string } | null }

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

/** An in-memory GitLab project: enough of the API for issues, milestones and users. */
function fakeGitlab(id: number, scopes = ['api']) {
  const issues = new Map<number, Issue>()
  const milestones: { id: number, title: string }[] = []
  const users = [{ id: 501, username: 'ana' }, { id: 502, username: 'bob' }]
  const notes = new Map<number, Note[]>()
  const branches = new Map<string, string>()
  const mergeRequests: MergeRequest[] = []
  const tags = new Map<string, string>()
  const releases: { tag_name: string, name: string, description: string, released_at: string, author: null, _links: { self: string } }[] = []
  let noteId = 7000
  const state: { failWrites: boolean, hideProject: boolean, writes: number, onWrite?: () => Promise<unknown> } = { failWrites: false, hideProject: false, writes: 0 }
  const fetch = vi.fn(async (input: URL | string, init?: RequestInit) => {
    const url = new URL(input)
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, string> & { assignee_ids?: number[], milestone_id?: number } : {}
    if (url.pathname === '/api/v4/users') {
      return json(users.filter(user => user.username === url.searchParams.get('username')))
    }
    if (url.pathname === '/api/v4/personal_access_tokens/self') {
      return json({ scopes })
    }
    if (url.pathname === '/api/v4/projects/group%2Fbalise') {
      return json({ id, path_with_namespace: 'group/balise', web_url: 'https://gitlab.test/group/balise' })
    }
    if (url.pathname === `/api/v4/projects/${id}` && !state.hideProject) {
      return json({ id, path_with_namespace: 'group/balise', web_url: 'https://gitlab.test/group/balise', default_branch: 'main' })
    }
    if (!url.pathname.startsWith(`/api/v4/projects/${id}/`) || state.hideProject) {
      return json({ message: '404 Not found' }, 404)
    }
    const path = url.pathname.replace(`/api/v4/projects/${id}`, '')
    if (method !== 'GET' && state.failWrites) {
      return json({ message: `token ${TOKEN} rejected` }, 500)
    }
    if (path === '/milestones' && method === 'GET') {
      return json(milestones.filter(milestone => milestone.title === url.searchParams.get('title')))
    }
    if (path === '/milestones' && method === 'POST') {
      const milestone = { id: 900 + milestones.length, title: body.title! }
      milestones.push(milestone)
      return json(milestone, 201)
    }
    if (path === '/repository/branches' && method === 'POST') {
      if (branches.has(body.branch!)) return json({ message: 'Branch already exists' }, 400)
      branches.set(body.branch!, body.ref!)
      return json({ name: body.branch }, 201)
    }
    if (path === '/releases' && method === 'POST') {
      if (releases.some(release => release.tag_name === body.tag_name)) return json({ message: 'Release already exists' }, 409)
      if (!tags.has(body.tag_name!)) tags.set(body.tag_name!, body.ref!)
      const release = { tag_name: body.tag_name!, name: body.name!, description: body.description!, released_at: new Date().toISOString(), author: null, _links: { self: `https://gitlab.test/group/balise/-/releases/${body.tag_name}` } }
      releases.push(release)
      return json(release, 201)
    }
    if (path === '/merge_requests' && method === 'POST') {
      const iid = mergeRequests.length + 1
      const mergeRequest: MergeRequest = { iid, title: body.title!, description: body.description!, state: 'opened', draft: body.title!.startsWith('Draft:'), web_url: `https://gitlab.test/group/balise/-/merge_requests/${iid}`, source_branch: body.source_branch!, target_branch: body.target_branch!, updated_at: new Date().toISOString(), author: null }
      mergeRequests.push(mergeRequest)
      return json(mergeRequest, 201)
    }
    if (path === '/issues' && method === 'POST') {
      state.writes++
      const iid = issues.size + 1
      const issue: Issue = { iid, title: body.title!, description: body.description ?? null, state: 'opened', web_url: `https://gitlab.test/group/balise/-/issues/${iid}`, due_date: body.due_date ?? null, updated_at: new Date().toISOString(), author: null, assignees: [], labels: [], milestone: null }
      apply(issue, body)
      issues.set(iid, issue)
      return json(issue, 201)
    }
    const notesMatch = /^\/issues\/(\d+)\/notes(?:\/(\d+))?$/.exec(path)
    if (notesMatch) {
      const list = notes.get(Number(notesMatch[1])) ?? []
      notes.set(Number(notesMatch[1]), list)
      const note = list.find(n => n.id === Number(notesMatch[2]))
      if (method === 'POST') {
        const created: Note = { id: noteId++, body: body.body!, system: false, created_at: new Date().toISOString(), author: { id: 999, username: 'balise-bot' } }
        list.push(created)
        return json(created, 201)
      }
      if (method === 'PUT' && note) {
        note.body = body.body!
        return json(note)
      }
      if (method === 'DELETE' && note) {
        list.splice(list.indexOf(note), 1)
        return new Response(null, { status: 204 })
      }
      return note || method !== 'GET' ? json(note ?? { message: '404 Not found' }, note ? 200 : 404) : json(list)
    }
    const match = /^\/issues\/(\d+)$/.exec(path)
    const issue = match && issues.get(Number(match[1]))
    if (match && !issue) {
      return json({ message: '404 Not found' }, 404)
    }
    if (issue && method === 'PUT') {
      state.writes++
      await state.onWrite?.()
      if (body.title !== undefined) issue.title = body.title
      if (body.description !== undefined) issue.description = body.description
      if (body.due_date !== undefined) issue.due_date = body.due_date || null
      if (body.state_event) issue.state = body.state_event === 'close' ? 'closed' : 'opened'
      apply(issue, body)
      touch(issue)
    }
    return json(issue ?? [])
  })

  function apply(issue: Issue, body: { assignee_ids?: number[], labels?: string, milestone_id?: number }) {
    if (body.assignee_ids) issue.assignees = body.assignee_ids.map(userId => ({ id: userId }))
    if (body.labels !== undefined) issue.labels = body.labels ? body.labels.split(',') : []
    if (body.milestone_id !== undefined) issue.milestone = milestones.find(milestone => milestone.id === body.milestone_id) ?? null
  }
  vi.stubGlobal('fetch', fetch)
  return { issues, milestones, notes, branches, mergeRequests, tags, releases, state, fetch }
}

/** GitLab bumps updated_at on every change; one second later keeps the order clear. */
function touch(issue: Issue, changes: Partial<Issue> = {}) {
  Object.assign(issue, changes, { updated_at: new Date(Math.max(Date.now(), Date.parse(issue.updated_at) + 1000)).toISOString() })
  return issue
}

afterEach(() => {
  vi.unstubAllGlobals()
})

const taskInput = { parentId: null, description: '', status: 'todo' as const, priority: 'none' as const, assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: [] }

async function setup(mode: 'read' | 'two_way' = 'two_way') {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'BAL', name: 'Balise', description: '' })
  const task = await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: project.id, title: 'Export roadmap' })
  const id = randomInt(1, 2 ** 31 - 1)
  const gitlab = fakeGitlab(id)
  await linkProject(db, client, owner.id, workspace.id, project.id, 'group/balise')
  if (mode === 'two_way') {
    await setSyncMode(db, client, owner.id, workspace.id, project.id, 'two_way')
  }
  return { owner, workspace, project, task, id, gitlab }
}

function issueHook(id: number, issue: Issue) {
  return gitlabWebhookSchema.parse({
    object_kind: 'issue',
    project: { id, web_url: 'https://gitlab.test/group/balise' },
    object_attributes: { ...issue, url: issue.web_url }
  })
}

async function mapping(taskId: string) {
  const [row] = await db.select().from(gitlabTaskIssues).where(eq(gitlabTaskIssues.taskId, taskId))
  return row
}

async function actions(workspaceId: string, taskId: string) {
  const rows = await db.select({ action: activityLog.action, data: activityLog.data }).from(activityLog).where(and(eq(activityLog.workspaceId, workspaceId), eq(activityLog.entityId, taskId)))
  return rows
}

describe('mergeIssue', () => {
  const base = { title: 'A', description: '', closed: false, dueDate: null, assignee: null, labels: [], priority: null, milestone: null }

  it('takes each change from the side that made it', () => {
    expect(mergeIssue(base, { ...base, title: 'B' }, { ...base, closed: true })).toEqual({ merged: { ...base, title: 'B', closed: true }, conflicts: [] })
  })

  it('lets GitLab win the text and state, and Balise the due date, when both changed', () => {
    const { merged, conflicts } = mergeIssue(base, { ...base, title: 'Balise', dueDate: '2026-12-01' }, { ...base, title: 'GitLab', dueDate: '2026-12-24' })
    expect(merged).toEqual({ ...base, title: 'GitLab', dueDate: '2026-12-01' })
    expect(conflicts).toEqual([
      { field: 'title', kept: 'GitLab', lost: 'Balise' },
      { field: 'dueDate', kept: '2026-12-01', lost: '2026-12-24' }
    ])
  })
})

describe('gitlab two-way sync', () => {
  it('syncs assignee, labels, priority and milestone both ways', async () => {
    const { owner, workspace, project, task, id, gitlab } = await setup()
    const ana = await addTestMember(db, workspace.id, 'member')
    await claimGitlabAccount(db, ana.id, 501, 'ana')
    const bug = await createLabel(db, owner.id, workspace.id, { name: 'bug', color: 'error' })
    const beta = await createMilestone(db, owner.id, workspace.id, { projectId: project.id, name: 'Beta', description: '', targetDate: null })
    await updateTask(db, owner.id, workspace.id, task.id, { assigneeId: ana.id, labelIds: [bug.id], priority: 'high', milestoneId: beta.id })

    await createTaskIssue(db, client, owner.id, workspace.id, task.id)
    expect(gitlab.issues.get(1)).toMatchObject({ assignees: [{ id: 501 }], labels: ['bug', 'priority::high'], milestone: { title: 'Beta' } })

    touch(gitlab.issues.get(1)!, { assignees: [], labels: ['Bug', 'backend', 'priority::urgent'], milestone: { id: 990, title: 'GA' } })
    await handleWebhook(db, client, issueHook(id, gitlab.issues.get(1)!))

    const updated = await getTask(db, owner.id, workspace.id, task.id)
    const [backend] = await db.select().from(labels).where(and(eq(labels.workspaceId, workspace.id), eq(labels.name, 'backend')))
    const [ga] = await db.select().from(milestones).where(and(eq(milestones.projectId, project.id), eq(milestones.name, 'GA')))
    expect(updated).toMatchObject({ assigneeId: null, priority: 'urgent', milestoneId: ga!.id })
    expect(updated.labelIds.sort()).toEqual([bug.id, backend!.id].sort())
    expect((await mapping(task.id))!.pendingAt).toBeNull()
  })

  it('keeps an assignee the other side cannot know', async () => {
    const { owner, workspace, task, id, gitlab } = await setup()
    const carl = await addTestMember(db, workspace.id, 'member')
    await createTaskIssue(db, client, owner.id, workspace.id, task.id)
    touch(gitlab.issues.get(1)!, { assignees: [{ id: 777 }] })
    await handleWebhook(db, client, issueHook(id, gitlab.issues.get(1)!))

    await updateTask(db, owner.id, workspace.id, task.id, { title: 'Renamed' })
    await pushPending(db, client)
    expect(gitlab.issues.get(1)).toMatchObject({ title: 'Renamed', assignees: [{ id: 777 }] })

    await updateTask(db, owner.id, workspace.id, task.id, { assigneeId: carl.id })
    await pushPending(db, client)
    expect(gitlab.issues.get(1)).toMatchObject({ assignees: [{ id: 777 }] })
  })

  it('links one GitLab account per user, and a GitLab sign-in takes it over', async () => {
    const { workspace } = await setup()
    const [ana, other] = [await addTestMember(db, workspace.id, 'member'), await addTestMember(db, workspace.id, 'member')]

    await claimGitlabAccount(db, other.id, 502, 'bob')
    await db.update(users).set({ gitlabUserId: null }).where(eq(users.gitlabUserId, 501))
    expect(await linkGitlabAccount(db, client, ana.id, 'ana')).toMatchObject({ gitlabUsername: 'ana', gitlabLinked: true })
    await expect(linkGitlabAccount(db, client, other.id, 'ana')).rejects.toMatchObject({ status: 409 })
    await expect(linkGitlabAccount(db, client, other.id, 'nobody')).rejects.toMatchObject({ status: 404 })

    await claimGitlabAccount(db, other.id, 501, 'ana')
    expect(await db.query.users.findFirst({ where: (u, { eq }) => eq(u.id, ana.id) })).toMatchObject({ gitlabUserId: null })
    expect(await db.query.users.findFirst({ where: (u, { eq }) => eq(u.id, other.id) })).toMatchObject({ gitlabUserId: 501 })
  })

  it('mirrors Balise comments as notes, then their edits and deletion, without echo', async () => {
    const { owner, workspace, project, task, gitlab } = await setup()
    await addComment(db, owner.id, workspace.id, task.id, 'Before the link')
    await createTaskIssue(db, client, owner.id, workspace.id, task.id)

    const comment = await addComment(db, owner.id, workspace.id, task.id, 'Started on it')
    await pushPending(db, client)
    expect(gitlab.notes.get(1)).toHaveLength(1)
    expect(gitlab.notes.get(1)![0]!.body).toContain('**Test** via Balise:\n\nStarted on it')

    await updateComment(db, owner.id, workspace.id, task.id, comment.id, 'Started on it, half done')
    await pushPending(db, client)
    expect(gitlab.notes.get(1)![0]!.body).toContain('half done')

    await refreshRemoteIssue(db, client, (await db.query.gitlabLinks.findFirst({ where: (l, { eq }) => eq(l.projectId, project.id) }))!, 1)
    expect(await listComments(db, owner.id, workspace.id, task.id)).toHaveLength(2)

    await deleteComment(db, owner.id, workspace.id, task.id, comment.id)
    await pushPending(db, client)
    expect(gitlab.notes.get(1)).toEqual([])
  })

  it('imports GitLab notes as comments, with their author when known, and follows their edits', async () => {
    const { owner, workspace, task, id, gitlab } = await setup()
    const ana = await addTestMember(db, workspace.id, 'member')
    await claimGitlabAccount(db, ana.id, 501, 'ana')
    await createTaskIssue(db, client, owner.id, workspace.id, task.id)
    const later = (seconds: number) => new Date(Date.now() + seconds * 1000).toISOString()
    gitlab.notes.set(1, [
      { id: 1, body: 'From Ana', system: false, created_at: later(1), author: { id: 501, username: 'ana' } },
      { id: 2, body: 'From a stranger', system: false, created_at: later(2), author: { id: 888, username: 'zoe' } },
      { id: 3, body: 'added ~bug label', system: true, created_at: later(3), author: { id: 501, username: 'ana' } }
    ])

    const note = gitlabWebhookSchema.parse({ object_kind: 'note', project: { id, web_url: 'https://gitlab.test/group/balise' }, issue: { iid: 1 } })
    await handleWebhook(db, client, note)
    expect(await listComments(db, owner.id, workspace.id, task.id)).toMatchObject([
      { authorId: ana.id, body: 'From Ana' },
      { authorId: null, body: '**@zoe** on GitLab:\n\nFrom a stranger' }
    ])

    gitlab.notes.get(1)![0]!.body = 'From Ana, edited'
    await handleWebhook(db, client, note)
    expect((await listComments(db, owner.id, workspace.id, task.id))[0]).toMatchObject({ body: 'From Ana, edited' })
    expect(await listComments(db, owner.id, workspace.id, task.id)).toHaveLength(2)
  })

  it('ignores a GitLab state older than the last one it applied', async () => {
    const { owner, workspace, task, id, gitlab } = await setup()
    await createTaskIssue(db, client, owner.id, workspace.id, task.id)
    const old = { ...gitlab.issues.get(1)!, title: 'Old title' }
    touch(gitlab.issues.get(1)!, { title: 'New title' })
    await handleWebhook(db, client, issueHook(id, gitlab.issues.get(1)!))

    await handleWebhook(db, client, issueHook(id, old))

    expect(await getTask(db, owner.id, workspace.id, task.id)).toMatchObject({ title: 'New title' })
  })

  it('keeps a task edit made while its push is in flight, and pushes it next', async () => {
    const { owner, workspace, task, gitlab } = await setup()
    await createTaskIssue(db, client, owner.id, workspace.id, task.id)
    await updateTask(db, owner.id, workspace.id, task.id, { dueDate: '2026-12-01' })
    touch(gitlab.issues.get(1)!, { title: 'GitLab title' })
    gitlab.state.onWrite = async () => {
      gitlab.state.onWrite = undefined
      await updateTask(db, owner.id, workspace.id, task.id, { title: 'Edited during push' })
    }

    await pushPending(db, client)
    expect(await getTask(db, owner.id, workspace.id, task.id)).toMatchObject({ title: 'Edited during push', dueDate: '2026-12-01' })
    expect((await mapping(task.id))!.pendingAt).not.toBeNull()

    await pushPending(db, client)
    expect(gitlab.issues.get(1)).toMatchObject({ title: 'Edited during push', due_date: '2026-12-01' })
  })

  it('creates the next occurrence of a recurring task closed in GitLab', async () => {
    const { owner, workspace, project, task, id, gitlab } = await setup()
    await updateTask(db, owner.id, workspace.id, task.id, { recurrence: 'weekly', dueDate: '2026-12-01' })
    await createTaskIssue(db, client, owner.id, workspace.id, task.id)
    touch(gitlab.issues.get(1)!, { state: 'closed' })

    await handleWebhook(db, client, issueHook(id, gitlab.issues.get(1)!))

    const [next] = await db.query.tasks.findMany({ where: (t, { and, eq, ne }) => and(eq(t.projectId, project.id), ne(t.id, task.id), eq(t.title, task.title)) })
    expect(next).toMatchObject({ status: 'todo', dueDate: '2026-12-08', recurrence: 'weekly' })
  })

  it('keeps the link when GitLab hides the whole project, and drops it when only the issue is gone', async () => {
    const { owner, workspace, task, gitlab } = await setup()
    await createTaskIssue(db, client, owner.id, workspace.id, task.id)
    await updateTask(db, owner.id, workspace.id, task.id, { title: 'Changed' })

    gitlab.state.hideProject = true
    await pushPending(db, client)
    expect(await mapping(task.id)).toMatchObject({ attempts: 1, lastError: 'GitLab issue not found' })

    gitlab.state.hideProject = false
    gitlab.issues.delete(1)
    await db.update(gitlabTaskIssues).set({ nextAttemptAt: new Date() }).where(eq(gitlabTaskIssues.taskId, task.id))
    await pushPending(db, client)
    expect(await mapping(task.id)).toBeUndefined()
    expect(await getTask(db, owner.id, workspace.id, task.id)).toMatchObject({ title: 'Changed' })
  })

  it('imports an issue once when asked twice at the same time', async () => {
    const { owner, workspace, project, task, gitlab } = await setup()
    await createTaskIssue(db, client, owner.id, workspace.id, task.id)
    gitlab.issues.set(2, { ...gitlab.issues.get(1)!, iid: 2, title: 'Imported', web_url: 'https://gitlab.test/group/balise/-/issues/2' })

    const results = await Promise.allSettled([1, 2].map(() => importIssue(db, client, owner.id, workspace.id, project.id, 2)))

    expect(results.map(result => result.status).sort()).toEqual(['fulfilled', 'rejected'])
    expect(await db.query.tasks.findMany({ where: (t, { and, eq }) => and(eq(t.projectId, project.id), eq(t.title, 'Imported')) })).toHaveLength(1)
  })

  it('creates an issue from a task and pushes later task changes once, ignoring their webhook echo', async () => {
    const { owner, workspace, task, id, gitlab } = await setup()

    expect(await createTaskIssue(db, client, owner.id, workspace.id, task.id)).toMatchObject({ twoWay: true, issue: { iid: 1, pending: false } })
    expect(gitlab.issues.get(1)).toMatchObject({ title: 'Export roadmap', state: 'opened' })

    await updateTask(db, owner.id, workspace.id, task.id, { title: 'Export roadmap as Markdown', status: 'done', dueDate: '2026-12-01' })
    expect((await getTaskIssue(db, owner.id, workspace.id, task.id)).issue).toMatchObject({ pending: true })

    await pushPending(db, client)
    expect(gitlab.issues.get(1)).toMatchObject({ title: 'Export roadmap as Markdown', state: 'closed', due_date: '2026-12-01' })
    expect((await getTaskIssue(db, owner.id, workspace.id, task.id)).issue).toMatchObject({ pending: false })

    const writes = gitlab.state.writes
    await handleWebhook(db, client, issueHook(id, gitlab.issues.get(1)!))
    expect((await mapping(task.id))!.pendingAt).toBeNull()
    await pushPending(db, client)
    expect(gitlab.state.writes).toBe(writes)
  })

  it('applies GitLab changes to the task without pushing them back', async () => {
    const { owner, workspace, task, id, gitlab } = await setup()
    await createTaskIssue(db, client, owner.id, workspace.id, task.id)
    touch(gitlab.issues.get(1)!, { title: 'Renamed in GitLab', state: 'closed' })

    await handleWebhook(db, client, issueHook(id, gitlab.issues.get(1)!))

    expect(await getTask(db, owner.id, workspace.id, task.id)).toMatchObject({ title: 'Renamed in GitLab', status: 'done' })
    expect((await mapping(task.id))!.pendingAt).toBeNull()
    expect(await actions(workspace.id, task.id)).toContainEqual(expect.objectContaining({ action: 'updated', data: expect.objectContaining({ source: 'gitlab', status: 'done' }) }))
  })

  it('resolves changes made on both sides and logs what was overwritten', async () => {
    const { owner, workspace, task, gitlab } = await setup()
    await createTaskIssue(db, client, owner.id, workspace.id, task.id)
    await updateTask(db, owner.id, workspace.id, task.id, { title: 'Balise title', dueDate: '2026-12-01' })
    touch(gitlab.issues.get(1)!, { title: 'GitLab title', due_date: '2026-12-24' })

    await pushPending(db, client)

    expect(await getTask(db, owner.id, workspace.id, task.id)).toMatchObject({ title: 'GitLab title', dueDate: '2026-12-01' })
    expect(gitlab.issues.get(1)).toMatchObject({ title: 'GitLab title', due_date: '2026-12-01' })
    expect(await actions(workspace.id, task.id)).toContainEqual(expect.objectContaining({ action: 'gitlab_conflict' }))
  })

  it('keeps Balise changes when GitLab fails, retries later and never exposes the token', async () => {
    const { owner, workspace, task, gitlab } = await setup()
    await createTaskIssue(db, client, owner.id, workspace.id, task.id)
    gitlab.state.failWrites = true

    expect(await updateTask(db, owner.id, workspace.id, task.id, { title: 'Offline edit' })).toMatchObject({ title: 'Offline edit' })
    const { failed } = await pushPending(db, client)
    const row = await mapping(task.id)

    expect(failed).toContain('group/balise#1: GitLab answered 500')
    expect(row).toMatchObject({ attempts: 1, lastError: 'GitLab answered 500' })
    expect(row!.nextAttemptAt!.getTime()).toBeGreaterThan(Date.now())
    expect(JSON.stringify({ failed, row })).not.toContain(TOKEN)
  })

  it('links an existing issue, imports another and unlinks without touching GitLab', async () => {
    const { owner, workspace, project, task, gitlab } = await setup()
    const other = await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: project.id, title: 'Other' })
    await createTaskIssue(db, client, owner.id, workspace.id, other.id)
    touch(gitlab.issues.get(1)!, { title: 'From GitLab', description: 'Details', due_date: '2026-12-24' })
    gitlab.issues.set(2, { ...gitlab.issues.get(1)!, iid: 2, title: 'Second issue', web_url: 'https://gitlab.test/group/balise/-/issues/2' })

    await expect(linkTaskIssue(db, client, owner.id, workspace.id, task.id, 1)).rejects.toMatchObject({ status: 409 })
    await unlinkTaskIssue(db, owner.id, workspace.id, other.id)
    await linkTaskIssue(db, client, owner.id, workspace.id, task.id, 1)
    expect(await getTask(db, owner.id, workspace.id, task.id)).toMatchObject({ title: 'From GitLab', description: 'Details', dueDate: '2026-12-24' })

    const imported = await importIssue(db, client, owner.id, workspace.id, project.id, 2)
    expect(imported).toMatchObject({ title: 'Second issue', ref: 'BAL-3' })
    await expect(importIssue(db, client, owner.id, workspace.id, project.id, 2)).rejects.toMatchObject({ status: 409 })

    const writes = gitlab.state.writes
    await unlinkTaskIssue(db, owner.id, workspace.id, task.id)
    expect(gitlab.issues.has(1)).toBe(true)
    expect(gitlab.state.writes).toBe(writes)
  })

  it('requires two-way mode, the api scope, an admin for the mode and a member for issues', async () => {
    const { owner, workspace, project, task, id } = await setup('read')
    const viewer = await addTestMember(db, workspace.id, 'viewer')
    const member = await addTestMember(db, workspace.id, 'member')
    const outsider = await createTestUser(db)
    const elsewhere = await createTestWorkspace(db, outsider.id)

    await expect(createTaskIssue(db, client, owner.id, workspace.id, task.id)).rejects.toMatchObject({ status: 400 })
    await expect(setSyncMode(db, client, member.id, workspace.id, project.id, 'two_way')).rejects.toMatchObject({ status: 403 })
    fakeGitlab(id, ['read_api'])
    await expect(setSyncMode(db, client, owner.id, workspace.id, project.id, 'two_way')).rejects.toMatchObject({ status: 400, message: 'The GitLab token needs the api scope to write to GitLab' })
    fakeGitlab(id)
    expect(await setSyncMode(db, client, owner.id, workspace.id, project.id, 'two_way')).toMatchObject({ mode: 'two_way' })

    await expect(createTaskIssue(db, client, viewer.id, workspace.id, task.id)).rejects.toMatchObject({ status: 403 })
    await expect(createTaskIssue(db, client, outsider.id, elsewhere.id, task.id)).rejects.toMatchObject({ status: 404 })
    await expect(getTaskIssue(db, outsider.id, elsewhere.id, task.id)).rejects.toMatchObject({ status: 404 })
    expect(await createTaskIssue(db, client, member.id, workspace.id, task.id)).toMatchObject({ issue: { iid: 1 } })
  })

  it('syncs a GitLab project two-way from one Balise project only', async () => {
    const { id } = await setup()
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    const project = await createProject(db, owner.id, workspace.id, { key: 'BAL', name: 'Balise', description: '' })
    fakeGitlab(id)
    await linkProject(db, client, owner.id, workspace.id, project.id, 'group/balise')

    await expect(setSyncMode(db, client, owner.id, workspace.id, project.id, 'two_way')).rejects.toMatchObject({ status: 409 })
  })

  it('opens a branch and a draft merge request that closes the linked issue', async () => {
    const { owner, workspace, task, gitlab } = await setup()
    await createTaskIssue(db, client, owner.id, workspace.id, task.id)

    const mergeRequest = await createTaskMergeRequest(db, client, owner.id, workspace.id, task.id)

    expect(mergeRequest).toMatchObject({ iid: 1, branch: 'bal-1-export-roadmap' })
    expect(gitlab.branches.get('bal-1-export-roadmap')).toBe('main')
    expect(gitlab.mergeRequests[0]).toMatchObject({ title: 'Draft: BAL-1 Export roadmap', description: 'Closes #1', target_branch: 'main' })
    await expect(createTaskMergeRequest(db, client, owner.id, workspace.id, task.id)).rejects.toMatchObject({ status: 409, message: 'This task already has an open merge request' })
    expect(branchName('BAL-2', 'Évite les « doublons » !')).toBe('bal-2-evite-les-doublons')
  })

  it('moves the task forward with its merge request, only when asked', async () => {
    const { owner, workspace, project, task, id } = await setup()
    const hook = (state: string, draft: boolean) => gitlabWebhookSchema.parse({
      object_kind: 'merge_request',
      project: { id, web_url: 'https://gitlab.test/group/balise' },
      object_attributes: { iid: 3, title: 'BAL-1 Export', description: null, state, url: 'https://gitlab.test/group/balise/-/merge_requests/3', source_branch: 'bal-1-export', draft, updated_at: new Date().toISOString() }
    })
    const status = async () => (await getTask(db, owner.id, workspace.id, task.id)).status

    await handleWebhook(db, client, hook('opened', true))
    expect(await status()).toBe('todo')

    await setFollowMergeRequests(db, owner.id, workspace.id, project.id, true)
    await handleWebhook(db, client, hook('opened', true))
    expect(await status()).toBe('in_progress')
    await handleWebhook(db, client, hook('opened', false))
    expect(await status()).toBe('in_review')
    await handleWebhook(db, client, hook('opened', true))
    expect(await status()).toBe('in_review')
    await handleWebhook(db, client, hook('merged', false))
    expect(await status()).toBe('done')
    expect((await mapping(task.id))).toBeUndefined()

    await updateTask(db, owner.id, workspace.id, task.id, { status: 'canceled' })
    await handleWebhook(db, client, hook('opened', false))
    expect(await status()).toBe('canceled')
  })

  it('publishes a release in GitLab once, for an admin, and follows releases published in GitLab', async () => {
    const { owner, workspace, project, id, gitlab } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    const planned = await createRelease(db, owner.id, workspace.id, { projectId: project.id, name: 'v1.2.0', description: 'Roadmap export', targetDate: null })
    expect((await listReleases(db, owner.id, workspace.id, project.id))[0]).toMatchObject({ gitlabUrl: null, gitlabPublishable: true })

    await expect(publishGitlabRelease(db, client, member.id, workspace.id, planned.id)).rejects.toMatchObject({ status: 403 })
    await publishGitlabRelease(db, client, owner.id, workspace.id, planned.id)
    expect(gitlab.tags.get('v1.2.0')).toBe('main')
    expect(gitlab.releases[0]).toMatchObject({ tag_name: 'v1.2.0', description: 'Roadmap export' })
    const [published] = await listReleases(db, owner.id, workspace.id, project.id)
    expect(published).toMatchObject({ gitlabUrl: 'https://gitlab.test/group/balise/-/releases/v1.2.0', gitlabPublishable: false })
    expect(published!.releasedAt).not.toBeNull()
    await expect(publishGitlabRelease(db, client, owner.id, workspace.id, planned.id)).rejects.toMatchObject({ status: 409 })

    const next = await createRelease(db, owner.id, workspace.id, { projectId: project.id, name: 'v1.3.0', description: '', targetDate: null })
    await handleWebhook(db, client, gitlabWebhookSchema.parse({ object_kind: 'release', project: { id, web_url: 'https://gitlab.test/group/balise' }, action: 'create', tag: 'v1.3.0', name: 'v1.3.0', url: 'https://gitlab.test/group/balise/-/releases/v1.3.0', created_at: new Date().toISOString() }))
    expect((await listReleases(db, owner.id, workspace.id, project.id)).find(release => release.id === next.id)).toMatchObject({ gitlabUrl: 'https://gitlab.test/group/balise/-/releases/v1.3.0' })
    expect((await listReleases(db, owner.id, workspace.id, project.id)).find(release => release.id === next.id)!.releasedAt).not.toBeNull()
  })
})
