import { and, desc, eq, inArray, type SQL } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import { taskRefPattern } from '#shared/schemas/tasks'
import type { GitlabItemKind, GitlabWebhook } from '#shared/schemas/gitlab'
import type { Db } from '../db'
import { gitlabItems, gitlabLinks, projects, tasks } from '../db/schema'
import { requireProjectRole, requireReader } from './access'
import { logActivity } from './activity'

export type GitlabItemInput = {
  kind: GitlabItemKind
  externalId: string
  title: string
  state: string
  url: string
  ref: string | null
  author: string | null
  updatedAt: Date
  text: string
}

export type GitlabLink = typeof gitlabLinks.$inferSelect

type GitlabProject = { id: number, path_with_namespace: string, web_url: string }
type Author = { username?: string } | null | undefined

export function createGitlabClient(config: { url: string, token: string }) {
  async function get<T>(path: string, query: Record<string, string> = {}): Promise<T> {
    if (!config.url || !config.token) {
      throw createError({ status: 503, message: 'GitLab is not configured' })
    }
    const url = new URL(`/api/v4${path}`, config.url)
    url.search = new URLSearchParams({ per_page: '100', ...query }).toString()
    let response: Response
    try {
      response = await fetch(url, { headers: { 'PRIVATE-TOKEN': config.token } })
    } catch {
      throw createError({ status: 502, message: 'GitLab is unreachable' })
    }
    if (response.status === 404) {
      throw createError({ status: 404, message: 'GitLab project not found' })
    }
    if (!response.ok) {
      throw createError({ status: 502, message: `GitLab answered ${response.status}` })
    }
    return response.json() as Promise<T>
  }

  return {
    getProject: (path: string) => get<GitlabProject>(`/projects/${encodeURIComponent(path)}`),

    async listItems(link: Pick<GitlabLink, 'gitlabProjectId' | 'webUrl'>, since: Date | null): Promise<GitlabItemInput[]> {
      const base = `/projects/${link.gitlabProjectId}`
      const updated: Record<string, string> = since ? { updated_after: since.toISOString() } : {}
      type Issue = { iid: number, title: string, description: string | null, state: string, web_url: string, updated_at: string, author: Author }
      type MergeRequest = Issue & { source_branch: string }
      type Pipeline = { id: number, ref: string, status: string, web_url: string, updated_at: string }
      type Tag = { name: string, message: string | null, commit: { created_at: string, author_name?: string } }
      type Release = { tag_name: string, name: string | null, description: string | null, released_at: string, author: Author, _links: { self: string } }

      const [issues, mergeRequests, pipelines, tags, releases] = await Promise.all([
        get<Issue[]>(`${base}/issues`, updated),
        get<MergeRequest[]>(`${base}/merge_requests`, updated),
        get<Pipeline[]>(`${base}/pipelines`, updated),
        get<Tag[]>(`${base}/repository/tags`),
        get<Release[]>(`${base}/releases`)
      ])
      return [
        ...issues.map(i => ({ kind: 'issue' as const, externalId: String(i.iid), title: i.title, state: i.state, url: i.web_url, ref: null, author: i.author?.username ?? null, updatedAt: new Date(i.updated_at), text: `${i.title}\n${i.description ?? ''}` })),
        ...mergeRequests.map(m => ({ kind: 'merge_request' as const, externalId: String(m.iid), title: m.title, state: m.state, url: m.web_url, ref: m.source_branch, author: m.author?.username ?? null, updatedAt: new Date(m.updated_at), text: `${m.title}\n${m.source_branch}\n${m.description ?? ''}` })),
        ...pipelines.map(p => ({ kind: 'pipeline' as const, externalId: String(p.id), title: `Pipeline #${p.id}`, state: p.status, url: p.web_url, ref: p.ref, author: null, updatedAt: new Date(p.updated_at), text: p.ref })),
        ...tags.map(t => ({ kind: 'tag' as const, externalId: t.name, title: t.name, state: 'created', url: `${link.webUrl}/-/tags/${encodeURIComponent(t.name)}`, ref: t.name, author: t.commit.author_name ?? null, updatedAt: new Date(t.commit.created_at), text: t.message ?? '' })),
        ...releases.map(r => ({ kind: 'release' as const, externalId: r.tag_name, title: r.name || r.tag_name, state: 'released', url: r._links.self, ref: r.tag_name, author: r.author?.username ?? null, updatedAt: new Date(r.released_at), text: r.description ?? '' }))
      ]
    }
  }
}

export type GitlabClient = ReturnType<typeof createGitlabClient>

export function webhookItem(payload: GitlabWebhook): GitlabItemInput {
  switch (payload.object_kind) {
    case 'issue': {
      const a = payload.object_attributes
      return { kind: 'issue', externalId: String(a.iid), title: a.title, state: a.state, url: a.url, ref: null, author: payload.user?.username ?? null, updatedAt: new Date(a.updated_at), text: `${a.title}\n${a.description ?? ''}` }
    }
    case 'merge_request': {
      const a = payload.object_attributes
      return { kind: 'merge_request', externalId: String(a.iid), title: a.title, state: a.state, url: a.url, ref: a.source_branch, author: payload.user?.username ?? null, updatedAt: new Date(a.updated_at), text: `${a.title}\n${a.source_branch}\n${a.description ?? ''}` }
    }
    case 'pipeline': {
      const a = payload.object_attributes
      return { kind: 'pipeline', externalId: String(a.id), title: payload.commit?.title ?? `Pipeline #${a.id}`, state: a.status, url: `${payload.project.web_url}/-/pipelines/${a.id}`, ref: a.ref, author: payload.user?.username ?? null, updatedAt: new Date(a.finished_at ?? a.created_at), text: a.ref }
    }
    case 'tag_push': {
      const name = payload.ref.replace(/^refs\/tags\//, '')
      const deleted = /^0+$/.test(payload.after)
      return { kind: 'tag', externalId: name, title: name, state: deleted ? 'deleted' : 'created', url: `${payload.project.web_url}/-/tags/${encodeURIComponent(name)}`, ref: name, author: payload.user_username ?? null, updatedAt: new Date(), text: payload.message ?? '' }
    }
    case 'release':
      return { kind: 'release', externalId: payload.tag, title: payload.name || payload.tag, state: payload.action === 'delete' ? 'deleted' : 'released', url: payload.url, ref: payload.tag, author: null, updatedAt: new Date(payload.released_at ?? payload.created_at), text: payload.description ?? '' }
  }
}

const refsPattern = new RegExp(taskRefPattern.source.slice(1, -1), 'gi')

function findTaskRefs(text: string) {
  return [...text.matchAll(refsPattern)].map(match => ({ key: match[1]!.toUpperCase(), number: Number(match[2]) }))
}

async function resolveTaskIds(db: Db, workspaceId: string, items: GitlabItemInput[]) {
  const refs = items.map(item => findTaskRefs(item.text)[0])
  const keys = [...new Set(refs.flatMap(ref => ref ? [ref.key] : []))]
  if (!keys.length) {
    return items.map(() => null)
  }
  const candidates = await db
    .select({ id: tasks.id, key: projects.key, number: tasks.number })
    .from(tasks)
    .innerJoin(projects, and(eq(projects.id, tasks.projectId), eq(projects.workspaceId, workspaceId)))
    .where(and(eq(tasks.workspaceId, workspaceId), inArray(projects.key, keys)))
  return refs.map(ref => candidates.find(c => ref && c.key === ref.key && c.number === ref.number)?.id ?? null)
}

export async function upsertItems(db: Db, link: GitlabLink, items: GitlabItemInput[]) {
  if (!items.length) {
    return 0
  }
  const taskIds = await resolveTaskIds(db, link.workspaceId, items)
  await db.transaction(async (tx) => {
    for (const [index, { text: _text, ...item }] of items.entries()) {
      const values = { ...item, workspaceId: link.workspaceId, linkId: link.id, taskId: taskIds[index] }
      await tx
        .insert(gitlabItems)
        .values(values)
        .onConflictDoUpdate({
          target: [gitlabItems.linkId, gitlabItems.kind, gitlabItems.externalId],
          set: { title: values.title, state: values.state, url: values.url, ref: values.ref, author: values.author, taskId: values.taskId, updatedAt: values.updatedAt }
        })
    }
    await logActivity(tx, { workspaceId: link.workspaceId, actorId: null, entityType: 'gitlab', entityId: link.projectId, action: 'synced', data: { path: link.path, count: items.length } })
  })
  return items.length
}

export async function syncLink(db: Db, client: GitlabClient, link: GitlabLink) {
  const startedAt = new Date()
  const items = await client.listItems(link, link.lastSyncedAt)
  const count = await upsertItems(db, link, items)
  await db.update(gitlabLinks).set({ lastSyncedAt: startedAt }).where(and(eq(gitlabLinks.workspaceId, link.workspaceId), eq(gitlabLinks.id, link.id)))
  return count
}

// No workspace filter: only used by the catch-up job and the webhook, which act for no user.
export async function listAllLinks(db: Db) {
  return db.select().from(gitlabLinks)
}

// A GitLab project can be linked in several workspaces: each link gets the item in its own workspace.
export async function handleWebhook(db: Db, payload: GitlabWebhook) {
  const links = await db.select().from(gitlabLinks).where(eq(gitlabLinks.gitlabProjectId, payload.project.id))
  const item = webhookItem(payload)
  for (const link of links) {
    await upsertItems(db, link, [item])
  }
  return links.length
}

export async function getLink(db: Db, actorId: string, workspaceId: string, projectId: string) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  const [link] = await db
    .select({ path: gitlabLinks.path, webUrl: gitlabLinks.webUrl, lastSyncedAt: gitlabLinks.lastSyncedAt })
    .from(gitlabLinks)
    .where(and(eq(gitlabLinks.workspaceId, workspaceId), eq(gitlabLinks.projectId, projectId), visible(gitlabLinks.projectId)))
  return link ?? null
}

export async function linkProject(db: Db, client: GitlabClient, actorId: string, workspaceId: string, projectId: string, path: string) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'admin')
  const [project] = await db.select({ id: projects.id }).from(projects).where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, projectId)))
  if (!project) {
    throw createError({ status: 404, message: 'Project not found' })
  }
  const remote = await client.getProject(path)
  const link = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(gitlabLinks)
      .values({ workspaceId, projectId, gitlabProjectId: remote.id, path: remote.path_with_namespace, webUrl: remote.web_url })
      .onConflictDoUpdate({ target: gitlabLinks.projectId, set: { gitlabProjectId: remote.id, path: remote.path_with_namespace, webUrl: remote.web_url, lastSyncedAt: null } })
      .returning()
    await logActivity(tx, { workspaceId, actorId, entityType: 'gitlab', entityId: projectId, action: 'linked', data: { path: row!.path } })
    return row!
  })
  await db.delete(gitlabItems).where(and(eq(gitlabItems.workspaceId, workspaceId), eq(gitlabItems.linkId, link.id)))
  await syncLink(db, client, link)
  return getLink(db, actorId, workspaceId, projectId)
}

export async function unlinkProject(db: Db, actorId: string, workspaceId: string, projectId: string) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'admin')
  await db.transaction(async (tx) => {
    const [row] = await tx.delete(gitlabLinks).where(and(eq(gitlabLinks.workspaceId, workspaceId), eq(gitlabLinks.projectId, projectId))).returning()
    if (!row) {
      throw createError({ status: 404, message: 'Project is not linked to GitLab' })
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'gitlab', entityId: projectId, action: 'unlinked', data: { path: row.path } })
  })
}

export async function listGitlabItems(db: Db, actorId: string, workspaceId: string, filter: { projectId?: string, taskId?: string, kind?: GitlabItemKind, limit: number }) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  const conditions: (SQL | undefined)[] = [
    eq(gitlabItems.workspaceId, workspaceId),
    visible(gitlabLinks.projectId),
    filter.projectId ? eq(gitlabLinks.projectId, filter.projectId) : undefined,
    filter.taskId ? eq(gitlabItems.taskId, filter.taskId) : undefined,
    filter.kind ? eq(gitlabItems.kind, filter.kind) : undefined
  ]
  return db
    .select({
      id: gitlabItems.id,
      kind: gitlabItems.kind,
      externalId: gitlabItems.externalId,
      title: gitlabItems.title,
      state: gitlabItems.state,
      url: gitlabItems.url,
      ref: gitlabItems.ref,
      author: gitlabItems.author,
      taskId: gitlabItems.taskId,
      updatedAt: gitlabItems.updatedAt
    })
    .from(gitlabItems)
    .innerJoin(gitlabLinks, and(eq(gitlabLinks.id, gitlabItems.linkId), eq(gitlabLinks.workspaceId, workspaceId)))
    .where(and(...conditions))
    .orderBy(desc(gitlabItems.updatedAt))
    .limit(filter.limit)
}
