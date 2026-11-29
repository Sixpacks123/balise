import { randomInt } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { gitlabWebhookSchema } from '#shared/schemas/gitlab'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { users } from '../db/schema'
import { createGitlabClient, getLink, handleWebhook, linkProject, listGitlabItems, listMyMergeRequests, syncLink, unlinkProject } from './gitlab'
import { listNotifications } from './notifications'
import { createProject, updateProject } from './projects'
import { createTask } from './tasks'

const db = useTestDb()
const TOKEN = 'glpat-secret-token'
const client = createGitlabClient({ url: 'https://gitlab.test', token: TOKEN })

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

function fakeGitlab(id: number, data: Partial<Record<'issues' | 'merge_requests' | 'pipelines' | 'tags' | 'releases' | 'commits', unknown[]>> = {}) {
  const fetch = vi.fn(async (input: URL | string, _init?: RequestInit) => {
    const url = new URL(input)
    const path = url.pathname.replace(`/api/v4/projects/${id}`, '')
    if (url.pathname === '/api/v4/projects/group%2Fbalise') {
      return json({ id, path_with_namespace: 'group/balise', web_url: 'https://gitlab.test/group/balise' })
    }
    const key = ({ '/issues': 'issues', '/merge_requests': 'merge_requests', '/pipelines': 'pipelines', '/repository/tags': 'tags', '/releases': 'releases', '/repository/commits': 'commits' } as const)[path]
    return key ? json(data[key] ?? []) : json({ message: '404 Not found' }, 404)
  })
  vi.stubGlobal('fetch', fetch)
  return fetch
}

afterEach(() => {
  vi.unstubAllGlobals()
})

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'BAL', name: 'Balise', description: '' })
  const task = await createTask(db, owner.id, workspace.id, { projectId: project.id, parentId: null, title: 'Sync', description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: [] })
  const id = randomInt(1, 2 ** 31 - 1)
  return { owner, workspace, project, task, id }
}

const mergeRequest = { iid: 42, title: 'Synchro GitLab', description: 'Closes BAL-1', state: 'opened', web_url: 'https://gitlab.test/group/balise/-/merge_requests/42', source_branch: 'bal-1-sync', updated_at: '2026-11-28T10:00:00Z', author: { username: 'aubin' } }

describe('gitlab', () => {
  it('links a project, syncs its items and attaches them to tasks by reference', async () => {
    const { owner, workspace, project, task, id } = await setup()
    const fetch = fakeGitlab(id, {
      merge_requests: [mergeRequest],
      pipelines: [{ id: 7, ref: 'main', status: 'success', web_url: 'https://gitlab.test/p/7', updated_at: '2026-11-28T10:00:00Z' }],
      tags: [{ name: 'v1.0.0', message: '', commit: { created_at: '2026-11-27T10:00:00Z' } }]
    })

    expect(await linkProject(db, client, owner.id, workspace.id, project.id, 'group/balise')).toMatchObject({ path: 'group/balise' })
    expect(fetch.mock.calls.every(([, init]) => JSON.stringify(init?.headers).includes(TOKEN))).toBe(true)

    const items = await listGitlabItems(db, owner.id, workspace.id, { projectId: project.id, limit: 50 })
    expect(items.map(i => i.kind).sort()).toEqual(['merge_request', 'pipeline', 'tag'])
    expect(await listGitlabItems(db, owner.id, workspace.id, { taskId: task.id, limit: 50 })).toMatchObject([{ kind: 'merge_request', externalId: '42', state: 'opened' }])
  })

  it('refuses GitLab in a general project, and a general type while linked', async () => {
    const { owner, workspace, project, id } = await setup()
    fakeGitlab(id)
    await linkProject(db, client, owner.id, workspace.id, project.id, 'group/balise')

    await expect(updateProject(db, owner.id, workspace.id, project.id, { kind: 'general' })).rejects.toMatchObject({ status: 409 })
    await unlinkProject(db, owner.id, workspace.id, project.id)
    await updateProject(db, owner.id, workspace.id, project.id, { kind: 'general' })
    await expect(linkProject(db, client, owner.id, workspace.id, project.id, 'group/balise')).rejects.toMatchObject({ status: 400 })
  })

  it('updates items from webhooks', async () => {
    const { owner, workspace, project, task, id } = await setup()
    fakeGitlab(id)
    await linkProject(db, client, owner.id, workspace.id, project.id, 'group/balise')

    const payload = gitlabWebhookSchema.parse({
      object_kind: 'merge_request',
      project: { id, web_url: 'https://gitlab.test/group/balise' },
      user: { username: 'aubin' },
      object_attributes: { ...mergeRequest, url: mergeRequest.web_url, state: 'merged' }
    })
    expect(await handleWebhook(db, client, payload)).toBe(1)
    expect(await listGitlabItems(db, owner.id, workspace.id, { taskId: task.id, limit: 50 })).toMatchObject([{ state: 'merged', author: 'aubin' }])
  })

  it('keeps the reviewers, assignees and latest pipeline of a merge request', async () => {
    const { owner, workspace, project, task, id } = await setup()
    fakeGitlab(id, { pipelines: [{ id: 6, ref: 'bal-1-sync', status: 'failed', web_url: 'https://gitlab.test/p/6', updated_at: '2026-11-28T09:00:00Z' }] })
    await linkProject(db, client, owner.id, workspace.id, project.id, 'group/balise')
    const reviewer = randomInt(1, 2 ** 31 - 1)
    const pipeline = (status: string, at: string) => gitlabWebhookSchema.parse({
      object_kind: 'pipeline',
      project: { id, web_url: 'https://gitlab.test/group/balise' },
      object_attributes: { id: 8, ref: 'refs/merge-requests/42/head', status, created_at: at, finished_at: null }
    })

    await handleWebhook(db, client, gitlabWebhookSchema.parse({
      object_kind: 'merge_request',
      project: { id, web_url: 'https://gitlab.test/group/balise' },
      user: { id: 77, username: 'ana' },
      reviewers: [{ id: reviewer, username: 'bob', name: 'Bob' }],
      assignees: [],
      object_attributes: { ...mergeRequest, url: mergeRequest.web_url, author_id: 76, target_branch: 'main', draft: false, detailed_merge_status: 'ci_still_running' }
    }))
    let [item] = await listGitlabItems(db, owner.id, workspace.id, { taskId: task.id, limit: 50 })
    expect(item).toMatchObject({ author: null, reviewers: [{ id: reviewer, username: 'bob', name: 'Bob' }], targetBranch: 'main', mergeStatus: 'ci_still_running', pipeline: { status: 'failed', url: 'https://gitlab.test/p/6' } })

    await handleWebhook(db, client, pipeline('running', '2026-11-28T11:00:00Z'))
    ;[item] = await listGitlabItems(db, owner.id, workspace.id, { taskId: task.id, limit: 50 })
    expect(item!.pipeline).toMatchObject({ status: 'running' })
  })

  it('lists the open merge requests waiting on a member', async () => {
    const { owner, workspace, project, task, id } = await setup()
    const gitlabUserId = randomInt(1, 2 ** 31 - 1)
    const person = { id: gitlabUserId, username: 'owner', name: 'Owner' }
    fakeGitlab(id, {
      merge_requests: [
        { ...mergeRequest, reviewers: [person] },
        { ...mergeRequest, iid: 43, description: '', author: { id: gitlabUserId, username: 'owner' } },
        { ...mergeRequest, iid: 44, reviewers: [person], state: 'merged' },
        { ...mergeRequest, iid: 45 }
      ]
    })
    await linkProject(db, client, owner.id, workspace.id, project.id, 'group/balise')

    expect(await listMyMergeRequests(db, owner.id, workspace.id)).toEqual({ linked: false, mergeRequests: [] })

    await db.update(users).set({ gitlabUserId, gitlabUsername: 'owner' }).where(eq(users.id, owner.id))
    const { mergeRequests } = await listMyMergeRequests(db, owner.id, workspace.id)
    expect(mergeRequests.map(m => [m.externalId, m.reviewing, m.authored, m.task?.ref ?? null]).sort()).toEqual([['42', true, false, task.ref], ['43', false, true, task.ref]])
    expect(mergeRequests[0]).toMatchObject({ projectKey: 'BAL' })

    const outsider = await createTestUser(db)
    await expect(listMyMergeRequests(db, outsider.id, workspace.id)).rejects.toMatchObject({ status: 404 })
  })

  it('notifies a member asked to review and the author of a merge request whose pipeline fails', async () => {
    const { owner, workspace, project, id } = await setup()
    fakeGitlab(id)
    await linkProject(db, client, owner.id, workspace.id, project.id, 'group/balise')
    const reviewer = await addTestMember(db, workspace.id, 'member')
    const [reviewerId, authorId] = [randomInt(1, 2 ** 31 - 1), randomInt(1, 2 ** 31 - 1)]
    await db.update(users).set({ gitlabUserId: reviewerId }).where(eq(users.id, reviewer.id))
    await db.update(users).set({ gitlabUserId: authorId }).where(eq(users.id, owner.id))
    const hook = (reviewers: { id: number, username: string }[]) => gitlabWebhookSchema.parse({
      object_kind: 'merge_request',
      project: { id, web_url: 'https://gitlab.test/group/balise' },
      reviewers,
      object_attributes: { ...mergeRequest, url: mergeRequest.web_url, author_id: authorId }
    })

    await handleWebhook(db, client, hook([{ id: reviewerId, username: 'rev' }]))
    await handleWebhook(db, client, hook([{ id: reviewerId, username: 'rev' }]))
    expect(await listNotifications(db, reviewer.id, workspace.id)).toMatchObject([{ kind: 'review_requested', ref: null, mergeRequest: { iid: '42', projectKey: 'BAL', url: mergeRequest.web_url } }])

    await handleWebhook(db, client, gitlabWebhookSchema.parse({
      object_kind: 'pipeline',
      project: { id, web_url: 'https://gitlab.test/group/balise' },
      object_attributes: { id: 9, ref: 'bal-1-sync', status: 'failed', created_at: '2026-11-28T11:00:00Z', finished_at: '2026-11-28T11:05:00Z' }
    }))
    expect(await listNotifications(db, owner.id, workspace.id)).toMatchObject([{ kind: 'pipeline_failed', mergeRequest: { iid: '42' } }])
    expect(await listNotifications(db, reviewer.id, workspace.id)).toHaveLength(1)
  })

  it('syncs only what changed since the last sync', async () => {
    const { owner, workspace, project, id } = await setup()
    const fetch = fakeGitlab(id)
    await linkProject(db, client, owner.id, workspace.id, project.id, 'group/balise')
    fetch.mockClear()

    const [link] = await db.query.gitlabLinks.findMany({ where: (l, { eq }) => eq(l.projectId, project.id) })
    await syncLink(db, client, link!)
    const issuesCall = fetch.mock.calls.map(([url]) => new URL(url)).find(url => url.pathname.endsWith('/issues'))!
    expect(issuesCall.searchParams.get('updated_after')).toBe(link!.lastSyncedAt!.toISOString())
  })

  it('reads the commits of the last days, then those pushed, and keeps their branch', async () => {
    const { owner, workspace, project, task, id } = await setup()
    const commit = { id: 'f'.repeat(40), title: `Fix ${task.ref}`, message: `Fix ${task.ref}\n\nDetails`, author_name: 'Aubin', author_email: 'Aubin@Test.local', committed_date: '2026-11-28T10:00:00Z', web_url: 'https://gitlab.test/c/f' }
    const fetch = fakeGitlab(id, { commits: [commit] })
    await linkProject(db, client, owner.id, workspace.id, project.id, 'group/balise')

    const commitsCall = fetch.mock.calls.map(([url]) => new URL(url)).find(url => url.pathname.endsWith('/repository/commits'))!
    expect(commitsCall.searchParams.get('all')).toBe('true')
    expect(Date.now() - Date.parse(commitsCall.searchParams.get('since')!)).toBeGreaterThan(29 * 86_400_000)
    expect(await listGitlabItems(db, owner.id, workspace.id, { taskId: task.id, kind: 'commit', limit: 50 })).toMatchObject([{ externalId: commit.id, title: `Fix ${task.ref}`, author: 'Aubin', ref: null }])

    await handleWebhook(db, client, gitlabWebhookSchema.parse({
      object_kind: 'push',
      project: { id, web_url: 'https://gitlab.test/group/balise' },
      user_id: 76,
      ref: 'refs/heads/bal-1-fix',
      commits: [{ id: commit.id, title: commit.title, message: commit.message, timestamp: commit.committed_date, url: commit.web_url, author: { name: 'Aubin', email: commit.author_email } }]
    }))
    const [link] = await db.query.gitlabLinks.findMany({ where: (l, { eq }) => eq(l.projectId, project.id) })
    await syncLink(db, client, link!)
    const [row] = await db.query.gitlabItems.findMany({ where: (item, { and, eq }) => and(eq(item.workspaceId, workspace.id), eq(item.externalId, commit.id)) })
    expect(row).toMatchObject({ kind: 'commit', ref: 'bal-1-fix', authorId: 76, authorEmail: 'aubin@test.local', taskId: task.id })
    expect(await listGitlabItems(db, owner.id, workspace.id, { projectId: project.id, limit: 50 })).toEqual([])
  })

  it('ignores a push that deletes a branch', async () => {
    const { owner, workspace, project, id } = await setup()
    fakeGitlab(id)
    await linkProject(db, client, owner.id, workspace.id, project.id, 'group/balise')

    expect(await handleWebhook(db, client, gitlabWebhookSchema.parse({ object_kind: 'push', project: { id, web_url: 'https://gitlab.test/group/balise' }, ref: 'refs/heads/old' }))).toBe(1)
    expect(await listGitlabItems(db, owner.id, workspace.id, { kind: 'commit', limit: 50 })).toEqual([])
  })

  it('never exposes the GitLab token in errors', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ message: `bad token ${TOKEN}` }, 401)))

    const error = await client.getProject('group/balise').catch(e => e)
    expect(error).toMatchObject({ status: 502 })
    expect(JSON.stringify(error) + String(error.message)).not.toContain(TOKEN)
  })

  it('keeps links and items inside their workspace and restricts linking to admins', async () => {
    const { owner, workspace, project, id } = await setup()
    fakeGitlab(id)
    const member = await addTestMember(db, workspace.id, 'member')
    const outsider = await createTestUser(db)
    const other = await createTestWorkspace(db, outsider.id)

    await expect(linkProject(db, client, member.id, workspace.id, project.id, 'group/balise')).rejects.toMatchObject({ status: 403 })
    await expect(linkProject(db, client, outsider.id, other.id, project.id, 'group/balise')).rejects.toMatchObject({ status: 404 })
    await linkProject(db, client, owner.id, workspace.id, project.id, 'group/balise')
    expect(await getLink(db, outsider.id, other.id, project.id)).toBeNull()
    await unlinkProject(db, owner.id, workspace.id, project.id)
    expect(await getLink(db, owner.id, workspace.id, project.id)).toBeNull()
  })
})
