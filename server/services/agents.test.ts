import { describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { v1CreateTaskSchema, v1StartTaskSchema, v1SubmitTaskSchema, v1TaskQuerySchema } from '#shared/schemas/v1'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { client, setupGitlab } from '../../test/gitlab'
import { members } from '../db/schema'
import { handleMcpMessage, toolListBytes } from '../v1/mcp'
import * as ops from '../v1/operations'
import { createAgent, deleteAgent, getAgentsOverview, listAgents, regenerateAgentToken, updateAgent } from './agents'
import { listActivity } from './activity'
import { listMembers } from './members'
import { listNotifications } from './notifications'
import { createProject, updateProject } from './projects'
import { resolveApiToken, type ApiAuth } from './tokens'
import { findUserByEmail } from './users'

const db = useTestDb()

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const web = await createProject(db, owner.id, workspace.id, { key: 'WEB', name: 'Web', description: '', kind: 'development' })
  const api = await createProject(db, owner.id, workspace.id, { key: 'API', name: 'API', description: '', kind: 'development' })
  return { owner, workspace, web, api }
}

async function authOf(token: string): Promise<ApiAuth> {
  const row = await resolveApiToken(db, token)
  return { userId: row!.userId, workspaceId: row!.workspaceId, role: row!.role, scopes: row!.scopes, agent: row!.agent }
}

function createTask(auth: ApiAuth, input: { project: string, title: string, assignee?: string }) {
  return ops.createTask(db, auth, v1CreateTaskSchema.parse(input))
}

function callTool(auth: ApiAuth, name: string, args: Record<string, unknown> = {}) {
  return handleMcpMessage(db, auth, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })
}

describe('agents', () => {
  it('creates an agent member with its own token, shown as an agent in members, comments and activity', async () => {
    const { owner, workspace } = await setup()
    const agent = await createAgent(db, owner.id, workspace.id, { name: 'Claude Code', access: 'contribute', projectIds: null })

    const auth = await authOf(agent.token)
    expect(auth).toMatchObject({ userId: agent.id, role: 'member', scopes: ['read', 'write'], agent: 'contribute' })
    expect(await listAgents(db, owner.id, workspace.id)).toMatchObject([{ id: agent.id, name: 'Claude Code', access: 'contribute', ownerName: owner.name, projectIds: null }])
    expect((await listMembers(db, owner.id, workspace.id)).find(m => m.userId === agent.id)).toMatchObject({ agent: true, role: 'member' })

    const task = await createTask(auth, { project: 'WEB', title: 'Fix login', assignee: 'me' })
    await ops.addComment(db, auth, task.ref, 'On it')
    expect((await ops.getTask(db, auth, task.ref)).comments).toMatchObject([{ author: 'Claude Code' }])
    const activity = await listActivity(db, owner.id, workspace.id, { limit: 10 })
    expect(activity.find(entry => entry.entityType === 'comment')).toMatchObject({ actorName: 'Claude Code', actorIsAgent: true })
    expect(activity.find(entry => entry.entityType === 'agent')).toMatchObject({ actorIsAgent: false, action: 'created' })
  })

  it('never signs in: an agent has no account found by email', async () => {
    const { owner, workspace } = await setup()
    const agent = await createAgent(db, owner.id, workspace.id, { name: 'Bot', access: 'read', projectIds: null })
    const email = (await listMembers(db, owner.id, workspace.id)).find(m => m.userId === agent.id)!.email

    expect(await findUserByEmail(db, email)).toBeUndefined()
  })

  it('limits a read agent to reading', async () => {
    const { owner, workspace } = await setup()
    const agent = await createAgent(db, owner.id, workspace.id, { name: 'Reader', access: 'read', projectIds: null })
    const auth = await authOf(agent.token)

    expect(auth).toMatchObject({ role: 'viewer', scopes: ['read'] })
    expect(await callTool(auth, 'create_task', { project: 'WEB', title: 'Nope' })).toMatchObject({ result: { isError: true } })
  })

  it('keeps planning, deletion and labels for agents with manage access, and hides those tools from the others', async () => {
    const { owner, workspace } = await setup()
    const agent = await createAgent(db, owner.id, workspace.id, { name: 'Claude Code', access: 'contribute', projectIds: null })
    const auth = await authOf(agent.token)
    const task = await createTask(auth, { project: 'WEB', title: 'Fix login' })

    await expect(ops.deleteTask(db, auth, task.ref)).rejects.toMatchObject({ status: 403 })
    await expect(ops.createMilestone(db, auth, 'WEB', { name: 'v1', description: '', target: null })).rejects.toMatchObject({ status: 403 })
    expect(await callTool(auth, 'delete_task', { ref: task.ref })).toMatchObject({ result: { isError: true, content: [{ text: expect.stringContaining('manage access') }] } })
    const list = await handleMcpMessage(db, auth, { jsonrpc: '2.0', id: 1, method: 'tools/list' }) as { result: { tools: { name: string }[] } }
    const names = list.result.tools.map(tool => tool.name)
    expect(names).toContain('update_task')
    expect(names).not.toContain('delete_task')
    expect(names).not.toContain('publish_gitlab_release')

    await updateAgent(db, owner.id, workspace.id, agent.id, { access: 'manage' })
    const manager = await authOf(agent.token)
    await ops.createMilestone(db, manager, 'WEB', { name: 'v1', description: '', target: null })
    await ops.deleteTask(db, manager, task.ref)
  })

  it('restricts an agent to some projects', async () => {
    const { owner, workspace, web } = await setup()
    const agent = await createAgent(db, owner.id, workspace.id, { name: 'Claude Code', access: 'contribute', projectIds: [web.id] })
    const auth = await authOf(agent.token)

    expect((await ops.listProjects(db, auth)).map(p => p.key)).toEqual(['WEB'])
    await createTask(auth, { project: 'WEB', title: 'Allowed' })
    await expect(createTask(auth, { project: 'API', title: 'Hidden' })).rejects.toMatchObject({ status: 404 })
    expect(await listAgents(db, owner.id, workspace.id)).toMatchObject([{ projectIds: [web.id] }])

    await updateAgent(db, owner.id, workspace.id, agent.id, { projectIds: null })
    expect((await ops.listProjects(db, auth)).map(p => p.key).sort()).toEqual(['API', 'WEB'])
  })

  it('stops the token when the owner leaves or loses the role the agent has', async () => {
    const { owner, workspace } = await setup()
    const dev = await addTestMember(db, workspace.id, 'member')
    const agent = await createAgent(db, dev.id, workspace.id, { name: 'Claude Code', access: 'contribute', projectIds: null })
    expect(await resolveApiToken(db, agent.token)).not.toBeNull()

    await db.update(members).set({ role: 'viewer' }).where(eq(members.userId, dev.id))
    expect(await resolveApiToken(db, agent.token)).toBeNull()

    await db.delete(members).where(eq(members.userId, dev.id))
    expect(await resolveApiToken(db, agent.token)).toBeNull()
    expect(await listAgents(db, owner.id, workspace.id)).toHaveLength(1)
  })

  it('lets only the owner or an admin change, regenerate or delete an agent', async () => {
    const { owner, workspace } = await setup()
    const dev = await addTestMember(db, workspace.id, 'member')
    const other = await addTestMember(db, workspace.id, 'member')
    const agent = await createAgent(db, dev.id, workspace.id, { name: 'Claude Code', access: 'contribute', projectIds: null })

    await expect(updateAgent(db, other.id, workspace.id, agent.id, { name: 'Mine' })).rejects.toMatchObject({ status: 403 })
    await updateAgent(db, dev.id, workspace.id, agent.id, { name: 'Codex' })

    const { token } = await regenerateAgentToken(db, owner.id, workspace.id, agent.id)
    expect(await resolveApiToken(db, agent.token)).toBeNull()
    expect(await resolveApiToken(db, token)).toMatchObject({ agent: 'contribute' })

    await deleteAgent(db, dev.id, workspace.id, agent.id)
    expect(await resolveApiToken(db, token)).toBeNull()
    expect(await listAgents(db, owner.id, workspace.id)).toEqual([])
    expect((await listMembers(db, owner.id, workspace.id)).some(m => m.userId === agent.id)).toBe(false)
  })

  it('needs member role to create an agent, and projects visible to its creator', async () => {
    const { workspace } = await setup()
    const viewer = await addTestMember(db, workspace.id, 'viewer')
    const outsider = await createTestUser(db)
    const elsewhere = await createTestWorkspace(db, outsider.id)
    const foreign = await createProject(db, outsider.id, elsewhere.id, { key: 'OUT', name: 'Out', description: '', kind: 'development' })

    await expect(createAgent(db, viewer.id, workspace.id, { name: 'Bot', access: 'read', projectIds: null })).rejects.toMatchObject({ status: 403 })
    await expect(createAgent(db, outsider.id, workspace.id, { name: 'Bot', access: 'read', projectIds: null })).rejects.toMatchObject({ status: 404 })
    const dev = await addTestMember(db, workspace.id, 'member')
    await expect(createAgent(db, dev.id, workspace.id, { name: 'Bot', access: 'read', projectIds: [foreign.id] })).rejects.toMatchObject({ status: 400 })
  })

  it('takes a task, opens its branch and merge request, then hands it back for review', async () => {
    const { owner, workspace, gitlab } = await setupGitlab(db)
    const agent = await createAgent(db, owner.id, workspace.id, { name: 'Claude Code', access: 'contribute', projectIds: null })
    const auth = await authOf(agent.token)

    const started = await ops.startTask(db, client, auth, 'BAL-1', v1StartTaskSchema.parse({}))
    expect(started).toMatchObject({ ref: 'BAL-1', status: 'in_progress', assignee: expect.stringMatching(/^claude-code-[0-9a-f]{6}@agents\.invalid$/), branch: 'bal-1-export-roadmap', mergeRequest: expect.stringContaining('merge_requests') })
    expect(gitlab.mergeRequests).toHaveLength(1)

    const submitted = await ops.submitTask(db, auth, 'BAL-1', v1SubmitTaskSchema.parse({ done: ['Export to Markdown'], risks: ['Check the dates'] }))
    expect(submitted.status).toBe('in_review')
    expect(submitted.comments.at(-1)!.body).toBe(`**Ready for review**\n\n**Done**\n- Export to Markdown\n\n**Watch out**\n- Check the dates\n\nMerge request: ${started.mergeRequest}`)
    expect(await listNotifications(db, owner.id, workspace.id)).toMatchObject([{ kind: 'agent_submitted', ref: 'BAL-1' }])
  })

  it('takes the tasks of its owner without force', async () => {
    const { owner, workspace } = await setup()
    const agent = await createAgent(db, owner.id, workspace.id, { name: 'Claude Code', access: 'contribute', projectIds: null })
    const auth = await authOf(agent.token)
    const ownerAuth: ApiAuth = { userId: owner.id, workspaceId: workspace.id, role: 'owner', scopes: ['read', 'write'], agent: null }
    const mine = await createTask(ownerAuth, { project: 'WEB', title: 'Mine', assignee: 'me' })

    expect(await ops.me(db, auth)).toMatchObject({ user: 'Claude Code', owner: owner.email, agent: 'contribute' })
    expect(await ops.startTask(db, client, auth, mine.ref, { force: false })).toMatchObject({ status: 'in_progress' })
  })

  it('offers prompts to work on a task or pick the next one', async () => {
    const { owner, workspace } = await setup()
    const agent = await createAgent(db, owner.id, workspace.id, { name: 'Claude Code', access: 'contribute', projectIds: null })
    const auth = await authOf(agent.token)

    expect(await handleMcpMessage(db, auth, { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} })).toMatchObject({ result: { capabilities: { prompts: {} } } })
    const list = await handleMcpMessage(db, auth, { jsonrpc: '2.0', id: 1, method: 'prompts/list' }) as { result: { prompts: { name: string }[] } }
    expect(list.result.prompts.map(prompt => prompt.name)).toEqual(['work_on_task', 'next_task'])
    expect(await handleMcpMessage(db, auth, { jsonrpc: '2.0', id: 1, method: 'prompts/get', params: { name: 'work_on_task', arguments: { ref: 'WEB-3' } } }))
      .toMatchObject({ result: { messages: [{ role: 'user', content: { text: expect.stringContaining('start_task with ref WEB-3') } }] } })
    expect(await handleMcpMessage(db, auth, { jsonrpc: '2.0', id: 1, method: 'prompts/get', params: { name: 'work_on_task' } })).toMatchObject({ error: { message: 'Missing argument ref' } })
  })

  it('refuses a task held by someone else unless forced, and a finished one', async () => {
    const { owner, workspace } = await setup()
    const agent = await createAgent(db, owner.id, workspace.id, { name: 'Claude Code', access: 'contribute', projectIds: null })
    const auth = await authOf(agent.token)
    const ownerAuth: ApiAuth = { userId: owner.id, workspaceId: workspace.id, role: 'owner', scopes: ['read', 'write'], agent: null }
    const colleague = await addTestMember(db, workspace.id, 'member')
    const held = await createTask(ownerAuth, { project: 'WEB', title: 'Theirs', assignee: colleague.email })

    await expect(ops.startTask(db, client, auth, held.ref, { force: false })).rejects.toMatchObject({ status: 409 })
    expect(await ops.startTask(db, client, auth, held.ref, { force: true })).toMatchObject({ status: 'in_progress', branch: null, mergeRequest: null })
    await expect(ops.submitTask(db, ownerAuth, held.ref, v1SubmitTaskSchema.parse({ done: ['x'] }))).rejects.toMatchObject({ status: 409 })

    await ops.updateTask(db, ownerAuth, held.ref, { status: 'done' })
    await expect(ops.startTask(db, client, auth, held.ref, { force: true })).rejects.toMatchObject({ status: 409 })
  })

  it('saves tokens: pages and fields, bounded comments, one-call context, compact writes without empty fields', async () => {
    const { owner, workspace } = await setup()
    const auth: ApiAuth = { userId: owner.id, workspaceId: workspace.id, role: 'owner', scopes: ['read', 'write'], agent: null }
    const parent = await createTask(auth, { project: 'WEB', title: 'Login' })
    const blocker = await createTask(auth, { project: 'WEB', title: 'Session store' })
    const task = await ops.createTask(db, auth, v1CreateTaskSchema.parse({ project: 'WEB', title: 'Fix login', parent: parent.ref }))
    await ops.updateTask(db, auth, task.ref, { blockedBy: [blocker.ref] })
    for (const body of ['one', 'two', 'three']) {
      await ops.addComment(db, auth, task.ref, body)
    }

    const first = await ops.listTasks(db, auth, v1TaskQuerySchema.parse({ project: 'WEB', limit: 2, fields: 'title' }))
    expect(first.tasks).toEqual([{ ref: parent.ref, title: 'Login' }, { ref: blocker.ref, title: 'Session store' }])
    const second = await ops.listTasks(db, auth, v1TaskQuerySchema.parse({ project: 'WEB', limit: 2, cursor: first.next! }))
    expect(second).toMatchObject({ tasks: [{ ref: task.ref }], next: null })

    expect(await ops.getTask(db, auth, task.ref, { comments: 2 })).toMatchObject({ comments: [{ body: 'two' }, { body: 'three' }], commentCount: 3 })

    expect(await ops.getTaskContext(db, auth, task.ref)).toMatchObject({
      project: { key: 'WEB', name: 'Web' },
      parentTask: { ref: parent.ref, title: 'Login', description: '' },
      blockers: [{ ref: blocker.ref, title: 'Session store', status: 'todo' }],
      branch: null,
      commentCount: 3
    })

    const result = await callTool(auth, 'update_task', { ref: task.ref, status: 'in_progress' }) as { result: { content: { text: string }[] } }
    expect(result.result.content[0]!.text.length).toBeLessThan(250)
    const written = JSON.parse(result.result.content[0]!.text)
    expect(written).toEqual({ ref: task.ref, parent: parent.ref, title: 'Fix login', status: 'in_progress', priority: 'none', blockedBy: [blocker.ref], updated: expect.any(String) })
  })

  it('shows what each agent is doing, with its week of calls and tasks, and filters the activity to agents', async () => {
    const { owner, workspace } = await setup()
    const ownerAuth: ApiAuth = { userId: owner.id, workspaceId: workspace.id, role: 'owner', scopes: ['read', 'write'], agent: null }
    const agent = await createAgent(db, owner.id, workspace.id, { name: 'Claude Code', access: 'contribute', projectIds: null })
    const auth = await authOf(agent.token)
    const first = await createTask(ownerAuth, { project: 'WEB', title: 'Fix login' })
    const second = await createTask(ownerAuth, { project: 'WEB', title: 'Fix logout' })

    await ops.startTask(db, client, auth, first.ref, { force: false })
    await callTool(auth, 'submit_task', { ref: first.ref, done: ['Fixed'] })
    await ops.startTask(db, client, auth, second.ref, { force: false })
    await callTool(auth, 'delete_task', { ref: second.ref })
    await ops.updateTask(db, ownerAuth, first.ref, { status: 'done' })
    await callTool(auth, 'get_task', { ref: first.ref })

    const [overview] = await getAgentsOverview(db, owner.id, workspace.id)
    expect(overview).toMatchObject({
      name: 'Claude Code',
      tasks: [{ ref: second.ref, status: 'in_progress' }],
      week: { calls: 3, errors: 1, started: 2, submitted: 1, validated: 1 }
    })
    expect(overview!.week.bytes).toBeGreaterThan(0)

    const activity = await listActivity(db, owner.id, workspace.id, { limit: 50, agents: true })
    expect(activity.length).toBeGreaterThan(0)
    expect(activity.every(entry => entry.actorIsAgent)).toBe(true)
  })

  it('measures the answers of an agent per tool and per task, and the weight of its tool list', async () => {
    const { owner, workspace } = await setup()
    const ownerAuth: ApiAuth = { userId: owner.id, workspaceId: workspace.id, role: 'owner', scopes: ['read', 'write'], agent: null }
    const agent = await createAgent(db, owner.id, workspace.id, { name: 'Claude Code', access: 'contribute', projectIds: null })
    const auth = await authOf(agent.token)
    const task = await createTask(ownerAuth, { project: 'WEB', title: 'Fix login' })

    await callTool(auth, 'get_task', { ref: task.ref.toLowerCase() })
    await callTool(auth, 'get_task', { ref: task.ref })
    await callTool(auth, 'comment_task', { ref: task.ref, body: 'On it' })
    await callTool(auth, 'delete_task', { ref: task.ref })
    await callTool(auth, 'list_projects')
    await callTool(auth, 'no_such_tool')

    const [overview] = await getAgentsOverview(db, owner.id, workspace.id)
    expect(overview!.week.calls).toBe(6)
    expect(overview!.week.byTool.map(row => row.tool).sort()).toEqual(['comment_task', 'delete_task', 'get_task', 'list_projects'])
    expect(overview!.week.byTool.find(row => row.tool === 'get_task')!.calls).toBe(2)
    expect(overview!.week.byTask).toMatchObject([{ ref: task.ref, title: 'Fix login', calls: 3 }])
    expect(overview!.week.byTask[0]!.bytes).toBeLessThan(overview!.week.bytes)
    expect(toolListBytes('read')).toBeLessThan(toolListBytes('contribute'))
    expect(toolListBytes('contribute')).toBeLessThan(toolListBytes('manage'))
  })

  it('keeps the usage of a deleted task, and hides the tasks the viewer cannot see', async () => {
    const { owner, workspace, api } = await setup()
    const ownerAuth: ApiAuth = { userId: owner.id, workspaceId: workspace.id, role: 'owner', scopes: ['read', 'write'], agent: null }
    const viewer = await addTestMember(db, workspace.id, 'member')
    const agent = await createAgent(db, owner.id, workspace.id, { name: 'Claude Code', access: 'contribute', projectIds: null })
    const auth = await authOf(agent.token)
    const web = await createTask(ownerAuth, { project: 'WEB', title: 'Fix login' })
    const hidden = await createTask(ownerAuth, { project: 'API', title: 'Secret' })
    const gone = await createTask(ownerAuth, { project: 'WEB', title: 'Obsolete' })

    await callTool(auth, 'get_task', { ref: web.ref })
    await callTool(auth, 'get_task', { ref: hidden.ref })
    await callTool(auth, 'get_task', { ref: gone.ref })
    const before = (await getAgentsOverview(db, owner.id, workspace.id))[0]!.week
    await ops.deleteTask(db, ownerAuth, gone.ref)
    await updateProject(db, owner.id, workspace.id, api.id, { isPrivate: true })

    const after = (await getAgentsOverview(db, owner.id, workspace.id))[0]!.week
    expect(after).toMatchObject({ calls: before.calls, bytes: before.bytes })
    expect(after.byTask.map(row => row.ref).sort()).toEqual([hidden.ref, web.ref].sort())
    const seen = (await getAgentsOverview(db, viewer.id, workspace.id))[0]!.week
    expect(seen.calls).toBe(3)
    expect(seen.byTask.map(row => row.ref)).toEqual([web.ref])
  })
})
