import { randomInt } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { gitlabWebhookSchema } from '#shared/schemas/gitlab'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { createGitlabClient, getLink, handleWebhook, linkProject, listGitlabItems, syncLink, unlinkProject } from './gitlab'
import { createProject, updateProject } from './projects'
import { createTask } from './tasks'

const db = useTestDb()
const TOKEN = 'glpat-secret-token'
const client = createGitlabClient({ url: 'https://gitlab.test', token: TOKEN })

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

function fakeGitlab(id: number, data: Partial<Record<'issues' | 'merge_requests' | 'pipelines' | 'tags' | 'releases', unknown[]>> = {}) {
  const fetch = vi.fn(async (input: URL | string, _init?: RequestInit) => {
    const url = new URL(input)
    const path = url.pathname.replace(`/api/v4/projects/${id}`, '')
    if (url.pathname === '/api/v4/projects/group%2Fbalise') {
      return json({ id, path_with_namespace: 'group/balise', web_url: 'https://gitlab.test/group/balise' })
    }
    const key = ({ '/issues': 'issues', '/merge_requests': 'merge_requests', '/pipelines': 'pipelines', '/repository/tags': 'tags', '/releases': 'releases' } as const)[path]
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
