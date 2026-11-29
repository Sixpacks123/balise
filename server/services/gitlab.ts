import { and, desc, eq, inArray, ne, or, sql, type SQL } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import { taskRefPattern } from '#shared/schemas/tasks'
import type { GitlabItemKind, GitlabWebhook } from '#shared/schemas/gitlab'
import type { Db } from '../db'
import { gitlabIssueQueue, gitlabItems, gitlabLinks, gitlabSkippedIssues, gitlabTaskIssues, projects, tasks, users, type GitlabIssueSnapshot, type GitlabPerson } from '../db/schema'
import { requireProjectRole, requireReader } from './access'
import { logActivity } from './activity'
import { applyRemoteIssue, importNewIssue, refreshRemoteIssue } from './gitlab-issues'
import { followMergeRequest } from './gitlab-merge-requests'
import { notifyFailedPipeline, notifyReviewers } from './gitlab-notifications'
import { followGitlabRelease } from './gitlab-releases'
import { requireModule } from './projects'

export type GitlabItemInput = {
  kind: GitlabItemKind
  externalId: string
  title: string
  state: string
  url: string
  ref: string | null
  author: string | null
  authorEmail?: string | null
  updatedAt: Date
  text: string
  issue?: GitlabIssueSnapshot
  draft?: boolean
  authorId?: number | null
  reviewers?: GitlabPerson[]
  assignees?: GitlabPerson[]
  targetBranch?: string | null
  mergeStatus?: string | null
  openedAt?: Date | null
}

export type GitlabLink = typeof gitlabLinks.$inferSelect

type GitlabProject = { id: number, path_with_namespace: string, web_url: string, default_branch: string | null }
export type GitlabMergeRequest = {
  iid: number
  title: string
  description: string | null
  state: string
  draft?: boolean
  web_url: string
  source_branch: string
  target_branch?: string
  detailed_merge_status?: string | null
  created_at?: string | null
  updated_at: string
  author: Author
  reviewers?: GitlabUser[]
  assignees?: GitlabUser[]
}
type Author = { id?: number, username?: string } | null | undefined
type GitlabUser = { id: number, username: string, name?: string | null }

const person = (user: GitlabUser): GitlabPerson => ({ id: user.id, username: user.username, name: user.name || user.username })

export type GitlabIssue = {
  iid: number
  title: string
  description: string | null
  state: string
  web_url: string
  due_date: string | null
  updated_at: string
  author: Author
  assignees?: { id: number }[]
  labels?: string[]
  milestone?: { title: string } | null
}

export type GitlabNote = { id: number, body: string, system: boolean, internal?: boolean, confidential?: boolean, created_at: string, author: { id: number, username: string } }

const priorities = ['low', 'medium', 'high', 'urgent'] as const
const priorityPrefix = 'priority::'

export function issueSnapshot(issue: Pick<GitlabIssue, 'title' | 'description' | 'state' | 'due_date' | 'assignees' | 'labels' | 'milestone'>): GitlabIssueSnapshot {
  const labels = issue.labels ?? []
  const priority = priorities.find(value => labels.some(label => label.toLowerCase() === `${priorityPrefix}${value}`)) ?? null
  return {
    title: issue.title,
    description: issue.description ?? '',
    closed: issue.state === 'closed',
    dueDate: issue.due_date ?? null,
    assignee: issue.assignees?.[0]?.id ?? null,
    labels: labels.filter(label => label.toLowerCase() !== `${priorityPrefix}${priority}`).sort(),
    priority,
    milestone: issue.milestone?.title ?? null
  }
}

export function mergeRequestItem(m: GitlabMergeRequest): GitlabItemInput {
  return {
    kind: 'merge_request',
    externalId: String(m.iid),
    title: m.title,
    state: m.state,
    url: m.web_url,
    ref: m.source_branch,
    author: m.author?.username ?? null,
    updatedAt: new Date(m.updated_at),
    text: `${m.title}\n${m.source_branch}\n${m.description ?? ''}`,
    draft: m.draft ?? false,
    authorId: m.author?.id ?? null,
    reviewers: (m.reviewers ?? []).map(person),
    assignees: (m.assignees ?? []).map(person),
    targetBranch: m.target_branch ?? null,
    mergeStatus: m.detailed_merge_status ?? null,
    openedAt: m.created_at ? new Date(m.created_at) : null
  }
}

export type GitlabRelease = { tag_name: string, name: string | null, description: string | null, released_at: string, author: Author, _links: { self: string } }

export function releaseItem(r: GitlabRelease): GitlabItemInput {
  return { kind: 'release', externalId: r.tag_name, title: r.name || r.tag_name, state: 'released', url: r._links.self, ref: r.tag_name, author: r.author?.username ?? null, updatedAt: new Date(r.released_at), text: r.description ?? '' }
}

type GitlabCommit = { id: string, title: string, message: string, author_name: string, author_email: string, committed_date: string, web_url: string }

/** A commit is attributed by its author's email, or by the GitLab account that pushed it when a hook says so. */
function commitItem(c: { id: string, title: string, message: string, url: string, at: string, authorName: string | null, authorEmail: string | null, pusherId?: number | null, branch?: string }): GitlabItemInput {
  return { kind: 'commit', externalId: c.id, title: c.title, state: 'pushed', url: c.url, ref: c.branch ?? null, author: c.authorName, authorEmail: c.authorEmail?.toLowerCase() ?? null, authorId: c.pusherId ?? null, updatedAt: new Date(c.at), text: c.message }
}

/** Commits read back by the catch-up job: the first sync of a link goes back this far. */
const commitHistoryDays = 30

export function issueItem(i: Pick<GitlabIssue, 'iid' | 'title' | 'description' | 'state' | 'web_url' | 'due_date' | 'updated_at' | 'author'>): GitlabItemInput {
  return { kind: 'issue', externalId: String(i.iid), title: i.title, state: i.state, url: i.web_url, ref: null, author: i.author?.username ?? null, updatedAt: new Date(i.updated_at), text: `${i.title}\n${i.description ?? ''}`, issue: issueSnapshot(i) }
}

/** GitLab parameters for the changed fields; labels and priority share one parameter, so both come from the full state. */
function issueFields(fields: Partial<GitlabIssueSnapshot>, full: GitlabIssueSnapshot, milestoneId: number | null) {
  return {
    ...(fields.title !== undefined && { title: fields.title }),
    ...(fields.description !== undefined && { description: fields.description }),
    ...(fields.dueDate !== undefined && { due_date: fields.dueDate ?? '' }),
    ...(fields.closed !== undefined && { state_event: fields.closed ? 'close' : 'reopen' }),
    ...(fields.assignee !== undefined && { assignee_ids: fields.assignee === null ? [] : [fields.assignee] }),
    ...((fields.labels !== undefined || fields.priority !== undefined) && { labels: [...full.labels, ...(full.priority ? [`${priorityPrefix}${full.priority}`] : [])].join(',') }),
    ...(fields.milestone !== undefined && { milestone_id: milestoneId ?? 0 })
  }
}

type RequestOptions = { method?: 'GET' | 'POST' | 'PUT' | 'DELETE', query?: Record<string, string>, body?: Record<string, unknown>, notFound?: string, conflict?: { status: number, message: string } }

// Errors carry a status and a fixed message only: never the token, nor GitLab's response body.
export function createGitlabClient(config: { url: string, token: string }) {
  async function request<T>(path: string, { method = 'GET', query = {}, body, notFound = 'Not found on GitLab', conflict }: RequestOptions = {}): Promise<T> {
    if (!config.url || !config.token) {
      throw createError({ status: 503, message: 'GitLab is not configured' })
    }
    const url = new URL(`/api/v4${path}`, config.url)
    if (method === 'GET') {
      url.search = new URLSearchParams({ per_page: '100', ...query }).toString()
    }
    let response: Response
    try {
      response = await fetch(url, {
        method,
        headers: { 'PRIVATE-TOKEN': config.token, ...(body && { 'content-type': 'application/json' }) },
        body: body && JSON.stringify(body)
      })
    } catch {
      throw createError({ status: 502, message: 'GitLab is unreachable' })
    }
    if (response.status === 404) {
      throw createError({ status: 404, message: notFound })
    }
    if (conflict && response.status === conflict.status) {
      throw createError({ status: 409, message: conflict.message })
    }
    if (!response.ok) {
      throw createError({ status: 502, message: `GitLab answered ${response.status}` })
    }
    return (response.status === 204 ? undefined : response.json()) as Promise<T>
  }

  function get<T>(path: string, query: Record<string, string> = {}) {
    return request<T>(path, { query })
  }

  const issuePath = (projectId: number, iid: number) => `/projects/${projectId}/issues/${iid}`

  // Milestones are matched by title, the project's own or its groups'; a missing one is created in the project.
  async function milestoneId(projectId: number, title: string | null) {
    if (!title) {
      return null
    }
    const found = await request<{ id: number, title: string }[]>(`/projects/${projectId}/milestones`, { query: { title, include_ancestors: 'true' } })
    const match = found.find(milestone => milestone.title.toLowerCase() === title.toLowerCase())
    return (match ?? await request<{ id: number }>(`/projects/${projectId}/milestones`, { method: 'POST', body: { title } })).id
  }

  return {
    getProject: (path: string) => request<GitlabProject>(`/projects/${encodeURIComponent(path)}`, { notFound: 'GitLab project not found' }),

    tokenScopes: async () => (await request<{ scopes: string[] }>('/personal_access_tokens/self', { notFound: 'Cannot read the GitLab token scopes' })).scopes,

    /** Every issue with that state and all those labels, page by page, up to a bound that keeps one import reasonable. */
    async listIssues(projectId: number, filter: { state: 'opened' | 'all', labels: string[] }, max = 5000) {
      const all: GitlabIssue[] = []
      for (let page = 1; all.length < max; page++) {
        const query: Record<string, string> = { state: filter.state, page: String(page), order_by: 'created_at', sort: 'asc', ...(filter.labels.length && { labels: filter.labels.join(',') }) }
        const issues = await get<GitlabIssue[]>(`/projects/${projectId}/issues`, query)
        all.push(...issues)
        if (issues.length < 100) break
      }
      return all
    },

    getIssue: (projectId: number, iid: number) => request<GitlabIssue>(issuePath(projectId, iid), { notFound: 'GitLab issue not found' }),

    createBranch: (projectId: number, branch: string, ref: string) => request<{ name: string }>(`/projects/${projectId}/repository/branches`, { method: 'POST', body: { branch, ref }, conflict: { status: 400, message: 'This branch already exists in GitLab' } }),

    createMergeRequest: (projectId: number, input: { source_branch: string, target_branch: string, title: string, description: string }) =>
      request<GitlabMergeRequest>(`/projects/${projectId}/merge_requests`, { method: 'POST', body: input, conflict: { status: 409, message: 'A merge request already exists for this branch' } }),

    createRelease: (projectId: number, input: { tag_name: string, name: string, description: string, ref: string }) =>
      request<GitlabRelease>(`/projects/${projectId}/releases`, { method: 'POST', body: input, conflict: { status: 409, message: 'GitLab already has a release for this tag' } }),

    findUser: async (username: string) => (await request<{ id: number, username: string }[]>('/users', { query: { username } }))[0] ?? null,

    async createIssue(projectId: number, fields: GitlabIssueSnapshot) {
      const { state_event: _state, due_date: _due, ...create } = issueFields(fields, fields, await milestoneId(projectId, fields.milestone))
      const issue = await request<GitlabIssue>(`/projects/${projectId}/issues`, { method: 'POST', body: { ...create, ...(fields.dueDate && { due_date: fields.dueDate }) } })
      return fields.closed ? request<GitlabIssue>(issuePath(projectId, issue.iid), { method: 'PUT', body: { state_event: 'close' } }) : issue
    },

    async updateIssue(projectId: number, iid: number, fields: Partial<GitlabIssueSnapshot>, full: GitlabIssueSnapshot) {
      const milestone = fields.milestone === undefined ? null : await milestoneId(projectId, fields.milestone)
      return request<GitlabIssue>(issuePath(projectId, iid), { method: 'PUT', body: issueFields(fields, full, milestone), notFound: 'GitLab issue not found' })
    },

    listNotes: (projectId: number, iid: number) => request<GitlabNote[]>(`${issuePath(projectId, iid)}/notes`, { query: { sort: 'asc', order_by: 'created_at' }, notFound: 'GitLab issue not found' }),

    createNote: (projectId: number, iid: number, body: string) => request<GitlabNote>(`${issuePath(projectId, iid)}/notes`, { method: 'POST', body: { body } }),

    updateNote: (projectId: number, iid: number, noteId: number, body: string) => request<GitlabNote>(`${issuePath(projectId, iid)}/notes/${noteId}`, { method: 'PUT', body: { body } }),

    deleteNote: (projectId: number, iid: number, noteId: number) => request<undefined>(`${issuePath(projectId, iid)}/notes/${noteId}`, { method: 'DELETE' }),

    async listItems(link: Pick<GitlabLink, 'gitlabProjectId' | 'webUrl'>, since: Date | null): Promise<GitlabItemInput[]> {
      const base = `/projects/${link.gitlabProjectId}`
      const updated: Record<string, string> = since ? { updated_after: since.toISOString() } : {}
      type Pipeline = { id: number, ref: string, status: string, web_url: string, updated_at: string }
      type Tag = { name: string, message: string | null, commit: { created_at: string, author_name?: string } }

      // Open merge requests are always read again: their reviewers and merge status matter for as long as they are open.
      const commitsSince = since ?? new Date(Date.now() - commitHistoryDays * 86_400_000)
      const [issues, changedMergeRequests, openMergeRequests, pipelines, tags, releases, commits] = await Promise.all([
        get<GitlabIssue[]>(`${base}/issues`, updated),
        get<GitlabMergeRequest[]>(`${base}/merge_requests`, updated),
        since ? get<GitlabMergeRequest[]>(`${base}/merge_requests`, { state: 'opened' }) : [],
        get<Pipeline[]>(`${base}/pipelines`, updated),
        get<Tag[]>(`${base}/repository/tags`),
        get<GitlabRelease[]>(`${base}/releases`),
        get<GitlabCommit[]>(`${base}/repository/commits`, { since: commitsSince.toISOString(), all: 'true' })
      ])
      const mergeRequests = [...changedMergeRequests, ...openMergeRequests.filter(open => !changedMergeRequests.some(m => m.iid === open.iid))]
      return [
        ...issues.map(issueItem),
        ...mergeRequests.map(mergeRequestItem),
        ...pipelines.map(p => ({ kind: 'pipeline' as const, externalId: String(p.id), title: `Pipeline #${p.id}`, state: p.status, url: p.web_url, ref: p.ref, author: null, updatedAt: new Date(p.updated_at), text: p.ref })),
        ...tags.map(t => ({ kind: 'tag' as const, externalId: t.name, title: t.name, state: 'created', url: `${link.webUrl}/-/tags/${encodeURIComponent(t.name)}`, ref: t.name, author: t.commit.author_name ?? null, updatedAt: new Date(t.commit.created_at), text: t.message ?? '' })),
        ...releases.map(releaseItem),
        ...commits.map(c => commitItem({ id: c.id, title: c.title, message: c.message, url: c.web_url, at: c.committed_date, authorName: c.author_name, authorEmail: c.author_email }))
      ]
    }
  }
}

export type GitlabClient = ReturnType<typeof createGitlabClient>

type PushWebhook = Extract<GitlabWebhook, { object_kind: 'push' }>

export function pushItems(payload: PushWebhook): GitlabItemInput[] {
  const branch = payload.ref.replace(/^refs\/heads\//, '')
  return payload.commits.map(c => commitItem({ id: c.id, title: c.title, message: c.message, url: c.url, at: c.timestamp, authorName: c.author?.name ?? null, authorEmail: c.author?.email ?? null, pusherId: payload.user_id, branch }))
}

export function webhookItem(payload: Exclude<GitlabWebhook, { object_kind: 'note' | 'push' }>): GitlabItemInput {
  switch (payload.object_kind) {
    case 'issue': {
      const a = payload.object_attributes
      return { kind: 'issue', externalId: String(a.iid), title: a.title, state: a.state, url: a.url, ref: null, author: payload.user?.username ?? null, updatedAt: new Date(a.updated_at), text: `${a.title}\n${a.description ?? ''}` }
    }
    case 'merge_request': {
      const a = payload.object_attributes
      // The hook names who acted, not the author: the author's name is kept from the last read when they differ.
      const author = payload.user?.id === a.author_id ? payload.user : { id: a.author_id ?? undefined }
      return mergeRequestItem({ ...a, description: a.description ?? null, draft: a.draft ?? undefined, target_branch: a.target_branch ?? undefined, web_url: a.url, author, reviewers: payload.reviewers ?? undefined, assignees: payload.assignees ?? undefined })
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

// An issue linked to a task belongs to it; anything else goes to the first task its text mentions.
async function resolveTaskIds(db: Db, link: GitlabLink, items: GitlabItemInput[]) {
  const iids = items.flatMap(item => item.kind === 'issue' ? [Number(item.externalId)] : [])
  const linkedIssues = iids.length
    ? await db.select({ iid: gitlabTaskIssues.issueIid, taskId: gitlabTaskIssues.taskId }).from(gitlabTaskIssues).where(and(eq(gitlabTaskIssues.workspaceId, link.workspaceId), eq(gitlabTaskIssues.linkId, link.id), inArray(gitlabTaskIssues.issueIid, iids)))
    : []
  const refs = items.map(item => findTaskRefs(item.text)[0])
  const keys = [...new Set(refs.flatMap(ref => ref ? [ref.key] : []))]
  const candidates = keys.length
    ? await db
        .select({ id: tasks.id, key: projects.key, number: tasks.number })
        .from(tasks)
        .innerJoin(projects, and(eq(projects.id, tasks.projectId), eq(projects.workspaceId, link.workspaceId)))
        .where(and(eq(tasks.workspaceId, link.workspaceId), inArray(projects.key, keys)))
    : []
  return items.map((item, index) => {
    const linked = item.kind === 'issue' && linkedIssues.find(issue => String(issue.iid) === item.externalId)
    const ref = refs[index]
    return linked ? linked.taskId : candidates.find(c => ref && c.key === ref.key && c.number === ref.number)?.id ?? null
  })
}

export async function upsertItems(db: Db, link: GitlabLink, items: GitlabItemInput[]) {
  if (!items.length) {
    return 0
  }
  const taskIds = await resolveTaskIds(db, link, items)
  // The catch-up job reads every release again: only a new state may move a task or a release.
  const known = await db
    .select({ kind: gitlabItems.kind, externalId: gitlabItems.externalId, state: gitlabItems.state, title: gitlabItems.title, reviewers: gitlabItems.reviewers })
    .from(gitlabItems)
    .where(and(eq(gitlabItems.workspaceId, link.workspaceId), eq(gitlabItems.linkId, link.id), inArray(gitlabItems.externalId, items.map(item => item.externalId))))
  const changed = (item: GitlabItemInput) => !known.some(row => row.kind === item.kind && row.externalId === item.externalId && row.state === item.state && row.title === item.title)
  await db.transaction(async (tx) => {
    for (const [index, { text: _text, issue: _issue, ...item }] of items.entries()) {
      const values = { ...item, workspaceId: link.workspaceId, linkId: link.id, taskId: taskIds[index] }
      const [row] = await tx
        .insert(gitlabItems)
        .values(values)
        .onConflictDoUpdate({
          target: [gitlabItems.linkId, gitlabItems.kind, gitlabItems.externalId],
          set: {
            title: values.title,
            state: values.state,
            url: values.url,
            ref: values.ref,
            author: sql`coalesce(excluded.author, ${gitlabItems.author})`,
            taskId: values.taskId,
            updatedAt: values.updatedAt,
            // A merge pushes the commits again: they keep the branch and the pusher they were first seen with.
            ...(item.kind === 'commit' && {
              ref: sql`coalesce(${gitlabItems.ref}, excluded.ref)`,
              authorId: sql`coalesce(${gitlabItems.authorId}, excluded.author_id)`,
              authorEmail: values.authorEmail
            }),
            ...(item.kind === 'merge_request' && { draft: values.draft, authorId: values.authorId, reviewers: values.reviewers, assignees: values.assignees, targetBranch: values.targetBranch, mergeStatus: values.mergeStatus, ...(values.openedAt && { openedAt: values.openedAt }) })
          }
        })
        .returning({ id: gitlabItems.id })
      // The first sync of a link reads the past: it notifies nobody.
      if (link.lastSyncedAt && item.kind === 'merge_request' && item.state === 'opened') {
        const before = known.find(k => k.kind === 'merge_request' && k.externalId === item.externalId)?.reviewers ?? []
        const added = (item.reviewers ?? []).filter(person => !before.some(old => old.id === person.id))
        await notifyReviewers(tx, link.workspaceId, row!.id, added.map(person => person.id))
      }
      if (!changed(items[index]!)) {
        continue
      }
      if (link.lastSyncedAt && item.kind === 'pipeline' && item.state === 'failed') {
        await notifyFailedPipeline(tx, link, item.externalId, item.ref)
      }
      if (link.followMergeRequests && item.kind === 'merge_request' && values.taskId) {
        await followMergeRequest(tx, link, values.taskId, items[index]!)
      }
      if (item.kind === 'release') {
        await followGitlabRelease(tx, link, items[index]!)
      }
    }
    await logActivity(tx, { workspaceId: link.workspaceId, actorId: null, entityType: 'gitlab', entityId: link.projectId, action: 'synced', data: { path: link.path, count: items.length } })
  })
  return items.length
}

export async function syncLink(db: Db, client: GitlabClient, link: GitlabLink) {
  const startedAt = new Date()
  const items = await client.listItems(link, link.lastSyncedAt)
  const count = await upsertItems(db, link, items)
  for (const item of items) {
    if (item.issue) {
      await applyRemoteIssue(db, link, Number(item.externalId), item.issue, item.updatedAt)
      await refreshRemoteIssue(db, client, link, Number(item.externalId), { fields: false })
      await importNewIssue(db, client, link, Number(item.externalId), item.issue).catch((error: { message?: string }) => console.error(`[gitlab] cannot import ${link.path}#${item.externalId}`, error.message))
    }
  }
  await db.update(gitlabLinks).set({ lastSyncedAt: startedAt }).where(and(eq(gitlabLinks.workspaceId, link.workspaceId), eq(gitlabLinks.id, link.id)))
  return count
}

// No workspace filter: only used by the catch-up job and the webhook, which act for no user.
export async function listAllLinks(db: Db) {
  return db.select().from(gitlabLinks)
}

// A GitLab project can be linked in several workspaces: each link gets the item in its own workspace.
// An issue hook lacks assignees, labels and milestone titles: a linked issue is read again from the API.
export async function handleWebhook(db: Db, client: GitlabClient, payload: GitlabWebhook) {
  const links = await db.select().from(gitlabLinks).where(eq(gitlabLinks.gitlabProjectId, payload.project.id))
  if (payload.object_kind === 'note') {
    for (const link of links) {
      if (payload.issue) {
        await refreshRemoteIssue(db, client, link, payload.issue.iid, { fields: false })
      }
    }
    return links.length
  }
  if (payload.object_kind === 'push') {
    const items = pushItems(payload)
    for (const link of links) {
      await upsertItems(db, link, items)
    }
    return links.length
  }
  const item = webhookItem(payload)
  for (const link of links) {
    await upsertItems(db, link, [item])
    if (item.kind === 'issue') {
      await refreshRemoteIssue(db, client, link, Number(item.externalId))
    }
  }
  return links.length
}

export async function getLink(db: Db, actorId: string, workspaceId: string, projectId: string) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  const [link] = await db
    .select({ path: gitlabLinks.path, webUrl: gitlabLinks.webUrl, mode: gitlabLinks.mode, followMergeRequests: gitlabLinks.followMergeRequests, importState: gitlabLinks.importState, importLabels: gitlabLinks.importLabels, importPendingAt: gitlabLinks.importPendingAt, lastSyncedAt: gitlabLinks.lastSyncedAt })
    .from(gitlabLinks)
    .where(and(eq(gitlabLinks.workspaceId, workspaceId), eq(gitlabLinks.projectId, projectId), visible(gitlabLinks.projectId)))
  return link ?? null
}

export async function linkProject(db: Db, client: GitlabClient, actorId: string, workspaceId: string, projectId: string, path: string) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'admin')
  await requireModule(db, workspaceId, projectId, 'gitlab')
  const remote = await client.getProject(path)
  const [previous] = await db.select({ gitlabProjectId: gitlabLinks.gitlabProjectId }).from(gitlabLinks).where(and(eq(gitlabLinks.workspaceId, workspaceId), eq(gitlabLinks.projectId, projectId)))
  const link = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(gitlabLinks)
      .values({ workspaceId, projectId, gitlabProjectId: remote.id, path: remote.path_with_namespace, webUrl: remote.web_url })
      .onConflictDoUpdate({ target: gitlabLinks.projectId, set: { gitlabProjectId: remote.id, path: remote.path_with_namespace, webUrl: remote.web_url, mode: 'read', followMergeRequests: false, importPendingAt: null, lastSyncedAt: null } })
      .returning()
    await tx.delete(gitlabItems).where(and(eq(gitlabItems.workspaceId, workspaceId), eq(gitlabItems.linkId, row!.id)))
    await tx.delete(gitlabIssueQueue).where(and(eq(gitlabIssueQueue.workspaceId, workspaceId), eq(gitlabIssueQueue.linkId, row!.id)))
    const unlinked = await tx.delete(gitlabTaskIssues).where(and(eq(gitlabTaskIssues.workspaceId, workspaceId), eq(gitlabTaskIssues.linkId, row!.id))).returning({ issueIid: gitlabTaskIssues.issueIid })
    // The same GitLab project again: its issues still have their tasks, an import must not duplicate them.
    if (previous?.gitlabProjectId === remote.id) {
      if (unlinked.length) {
        await tx.insert(gitlabSkippedIssues).values(unlinked.map(issue => ({ workspaceId, linkId: row!.id, issueIid: issue.issueIid }))).onConflictDoNothing()
      }
    } else {
      await tx.delete(gitlabSkippedIssues).where(and(eq(gitlabSkippedIssues.workspaceId, workspaceId), eq(gitlabSkippedIssues.linkId, row!.id)))
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'gitlab', entityId: projectId, action: 'linked', data: { path: row!.path, unlinkedIssues: unlinked.length } })
    return row!
  })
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

const itemColumns = {
  id: gitlabItems.id,
  linkId: gitlabItems.linkId,
  kind: gitlabItems.kind,
  externalId: gitlabItems.externalId,
  title: gitlabItems.title,
  state: gitlabItems.state,
  url: gitlabItems.url,
  ref: gitlabItems.ref,
  author: gitlabItems.author,
  taskId: gitlabItems.taskId,
  draft: gitlabItems.draft,
  reviewers: gitlabItems.reviewers,
  assignees: gitlabItems.assignees,
  targetBranch: gitlabItems.targetBranch,
  mergeStatus: gitlabItems.mergeStatus,
  openedAt: gitlabItems.openedAt,
  updatedAt: gitlabItems.updatedAt
}

type ItemRow = { linkId: string, kind: GitlabItemKind, externalId: string, ref: string | null }

/** The latest pipeline of each merge request: on its source branch, or on its merge request ref. */
async function withPipelines<T extends ItemRow>(db: Db, workspaceId: string, rows: T[]) {
  const mergeRequests = rows.filter(row => row.kind === 'merge_request')
  const refsOf = (row: Omit<ItemRow, 'linkId'>) => [...row.ref ? [row.ref] : [], `refs/merge-requests/${row.externalId}/head`]
  const pipelines = mergeRequests.length
    ? await db
        .select({ linkId: gitlabItems.linkId, ref: gitlabItems.ref, status: gitlabItems.state, url: gitlabItems.url })
        .from(gitlabItems)
        .where(and(
          eq(gitlabItems.workspaceId, workspaceId),
          eq(gitlabItems.kind, 'pipeline'),
          inArray(gitlabItems.linkId, [...new Set(mergeRequests.map(row => row.linkId))]),
          inArray(gitlabItems.ref, mergeRequests.flatMap(refsOf))
        ))
        .orderBy(desc(gitlabItems.updatedAt))
    : []
  return rows.map(({ linkId, ...row }) => {
    const pipeline = row.kind === 'merge_request' ? pipelines.find(p => p.linkId === linkId && p.ref !== null && refsOf(row).includes(p.ref)) : undefined
    return { ...row, pipeline: pipeline ? { status: pipeline.status, url: pipeline.url } : null }
  })
}

export async function listGitlabItems(db: Db, actorId: string, workspaceId: string, filter: { projectId?: string, taskId?: string, kind?: GitlabItemKind, limit: number }) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  const conditions: (SQL | undefined)[] = [
    eq(gitlabItems.workspaceId, workspaceId),
    visible(gitlabLinks.projectId),
    filter.projectId ? eq(gitlabLinks.projectId, filter.projectId) : undefined,
    filter.taskId ? eq(gitlabItems.taskId, filter.taskId) : undefined,
    filter.kind ? eq(gitlabItems.kind, filter.kind) : ne(gitlabItems.kind, 'commit')
  ]
  const rows = await db
    .select(itemColumns)
    .from(gitlabItems)
    .innerJoin(gitlabLinks, and(eq(gitlabLinks.id, gitlabItems.linkId), eq(gitlabLinks.workspaceId, workspaceId)))
    .where(and(...conditions))
    .orderBy(desc(gitlabItems.updatedAt))
    .limit(filter.limit)
  return withPipelines(db, workspaceId, rows)
}

/** Open merge requests of the workspace that the actor wrote, reviews or is assigned, through their linked GitLab account. */
export async function listMyMergeRequests(db: Db, actorId: string, workspaceId: string) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  const [user] = await db.select({ gitlabUserId: users.gitlabUserId }).from(users).where(eq(users.id, actorId))
  const gitlabUserId = user?.gitlabUserId
  if (!gitlabUserId) {
    return { linked: false, mergeRequests: [] }
  }
  const includes = (column: typeof gitlabItems.reviewers | typeof gitlabItems.assignees) => sql`${column} @> ${JSON.stringify([{ id: gitlabUserId }])}::jsonb`
  const rows = await db
    .select({ ...itemColumns, authorId: gitlabItems.authorId, projectKey: projects.key, projectName: projects.name, taskNumber: tasks.number, taskTitle: tasks.title })
    .from(gitlabItems)
    .innerJoin(gitlabLinks, and(eq(gitlabLinks.id, gitlabItems.linkId), eq(gitlabLinks.workspaceId, workspaceId)))
    .innerJoin(projects, and(eq(projects.id, gitlabLinks.projectId), eq(projects.workspaceId, workspaceId)))
    .leftJoin(tasks, and(eq(tasks.id, gitlabItems.taskId), eq(tasks.workspaceId, workspaceId)))
    .where(and(
      eq(gitlabItems.workspaceId, workspaceId),
      visible(gitlabLinks.projectId),
      eq(gitlabItems.kind, 'merge_request'),
      eq(gitlabItems.state, 'opened'),
      or(eq(gitlabItems.authorId, gitlabUserId), includes(gitlabItems.reviewers), includes(gitlabItems.assignees))
    ))
    .orderBy(desc(gitlabItems.updatedAt))
    .limit(200)
  const mergeRequests = (await withPipelines(db, workspaceId, rows)).map(({ authorId, taskNumber, taskTitle, ...row }) => ({
    ...row,
    task: taskNumber === null ? null : { ref: `${row.projectKey}-${taskNumber}`, title: taskTitle! },
    reviewing: row.reviewers.some(person => person.id === gitlabUserId),
    assigned: row.assignees.some(person => person.id === gitlabUserId),
    authored: authorId === gitlabUserId
  }))
  return { linked: true, mergeRequests }
}
