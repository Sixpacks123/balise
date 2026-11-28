import { randomInt } from 'node:crypto'
import { afterEach, vi } from 'vitest'
import { createGitlabClient, linkProject } from '../server/services/gitlab'
import { setSyncMode } from '../server/services/gitlab-issues'
import { createProject } from '../server/services/projects'
import { createTask } from '../server/services/tasks'
import { createTestUser, createTestWorkspace, type TestDb } from './db'

export const TOKEN = 'glpat-secret-token'
export const client = createGitlabClient({ url: 'https://gitlab.test', token: TOKEN })

export type Note = { id: number, body: string, system: boolean, created_at: string, author: { id: number, username: string } }
type MergeRequest = { iid: number, title: string, description: string, state: string, draft: boolean, web_url: string, source_branch: string, target_branch: string, updated_at: string, author: null }
export type Issue = { iid: number, title: string, description: string | null, state: string, web_url: string, due_date: string | null, updated_at: string, author: null, assignees: { id: number }[], labels: string[], milestone: { id: number, title: string } | null }

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

/** An in-memory GitLab project: enough of the API for issues, milestones and users. */
export function fakeGitlab(id: number, scopes = ['api']) {
  const issues = new Map<number, Issue>()
  const milestones: { id: number, title: string }[] = []
  const users = [{ id: 501, username: 'ana' }, { id: 502, username: 'bob' }]
  const notes = new Map<number, Note[]>()
  const branches = new Map<string, string>()
  const mergeRequests: MergeRequest[] = []
  const tags = new Map<string, string>()
  const releases: { tag_name: string, name: string, description: string, released_at: string, author: null, _links: { self: string } }[] = []
  let noteId = 7000
  const state: { failWrites: boolean, hideProject: boolean, writes: number, onWrite?: () => Promise<unknown>, onCreate?: () => Promise<unknown> } = { failWrites: false, hideProject: false, writes: 0 }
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
    if (path === '/releases' && method === 'GET') {
      return json(releases)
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
    if (path === '/issues' && method === 'GET') {
      const wanted = url.searchParams.get('labels')?.split(',') ?? []
      const page = Number(url.searchParams.get('page') ?? 1)
      const matching = [...issues.values()].filter(issue => (url.searchParams.get('state') === 'all' || issue.state === url.searchParams.get('state')) && wanted.every(label => issue.labels.includes(label)))
      return json(matching.slice((page - 1) * 100, page * 100))
    }
    if (path === '/issues' && method === 'POST') {
      state.writes++
      const iid = issues.size + 1
      const issue: Issue = { iid, title: body.title!, description: body.description ?? null, state: 'opened', web_url: `https://gitlab.test/group/balise/-/issues/${iid}`, due_date: body.due_date ?? null, updated_at: new Date().toISOString(), author: null, assignees: [], labels: [], milestone: null }
      apply(issue, body)
      issues.set(iid, issue)
      await state.onCreate?.()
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
  /** An issue written in GitLab by someone, not by Balise. */
  function addIssue(fields: Partial<Issue> & { title: string }) {
    const iid = issues.size + 1
    const issue: Issue = { iid, description: '', state: 'opened', web_url: `https://gitlab.test/group/balise/-/issues/${iid}`, due_date: null, updated_at: new Date().toISOString(), author: null, assignees: [], labels: [], milestone: null, ...fields }
    issues.set(iid, issue)
    return issue
  }
  vi.stubGlobal('fetch', fetch)
  return { issues, milestones, notes, branches, mergeRequests, tags, releases, state, fetch, addIssue }
}

/** GitLab bumps updated_at on every change; one second later keeps the order clear. */
export function touch(issue: Issue, changes: Partial<Issue> = {}) {
  Object.assign(issue, changes, { updated_at: new Date(Math.max(Date.now(), Date.parse(issue.updated_at) + 1000)).toISOString() })
  return issue
}

afterEach(() => {
  vi.unstubAllGlobals()
})

export const taskInput = { parentId: null, description: '', status: 'todo' as const, priority: 'none' as const, assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: [] }

export async function setupGitlab(db: TestDb, mode: 'read' | 'two_way' = 'two_way') {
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
