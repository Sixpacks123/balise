import { describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { v1CreateTaskSchema, v1SubmitTaskSchema } from '#shared/schemas/v1'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { client } from '../../test/gitlab'
import { comments, taskHandoffs } from '../db/schema'
import { handleMcpMessage } from '../v1/mcp'
import * as ops from '../v1/operations'
import { createAgent } from './agents'
import { getHandoff, saveHandoff } from './handoffs'
import { createProject } from './projects'
import { getTaskByRef } from './tasks'
import { resolveApiToken, type ApiAuth } from './tokens'

const db = useTestDb()

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  await createProject(db, owner.id, workspace.id, { key: 'WEB', name: 'Web', description: '', kind: 'development' })
  const agent = await createAgent(db, owner.id, workspace.id, { name: 'Claude Code', access: 'contribute', projectIds: null })
  const row = await resolveApiToken(db, agent.token)
  const auth: ApiAuth = { userId: row!.userId, workspaceId: row!.workspaceId, role: row!.role, scopes: row!.scopes, agent: row!.agent }
  const ownerAuth: ApiAuth = { userId: owner.id, workspaceId: workspace.id, role: 'owner', scopes: ['read', 'write'], agent: null }
  const { ref } = await ops.createTask(db, ownerAuth, v1CreateTaskSchema.parse({ project: 'WEB', title: 'Fix login' }))
  const task = await getTaskByRef(db, owner.id, workspace.id, ref)
  return { owner, workspace, auth, ownerAuth, task }
}

describe('handoffs', () => {
  it('saves the report of submit_task as the handoff, given first by start_task and get_task_context with the comments written since', async () => {
    const { owner, workspace, auth, ownerAuth, task } = await setup()
    await ops.addComment(db, ownerAuth, task.ref, 'Before the work')
    expect(await ops.startTask(db, client, auth, task.ref, { force: false })).toMatchObject({ handoff: null, comments: [{ body: 'Before the work' }] })

    await ops.submitTask(db, auth, task.ref, v1SubmitTaskSchema.parse({ done: ['Session fixed'], files: ['server/auth.ts'], remaining: ['Logout'], risks: ['Cookies are shared'] }))
    await ops.addComment(db, ownerAuth, task.ref, 'Do the logout too')

    const context = await ops.getTaskContext(db, auth, task.ref)
    expect(Object.keys(context)[0]).toBe('handoff')
    expect(context).toMatchObject({
      handoff: { done: ['Session fixed'], files: ['server/auth.ts'], remaining: ['Logout'], risks: ['Cookies are shared'], author: 'Claude Code' },
      comments: [{ body: 'Do the logout too' }],
      commentCount: 3
    })
    expect((await ops.getTask(db, auth, task.ref)).comments.at(1)!.body).toContain('**Files**\n- server/auth.ts')

    const tool = await handleMcpMessage(db, auth, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_task_context', arguments: { ref: task.ref } } }) as { result: { content: { text: string }[] } }
    expect(tool.result.content[0]!.text).toMatch(/^\{"handoff":\{"done":\["Session fixed"\]/)
    expect(await getHandoff(db, owner.id, workspace.id, task.id)).toMatchObject({ authorName: 'Claude Code', authorIsAgent: true })

    const since = new Date().toISOString()
    expect(await ops.getTaskContext(db, auth, task.ref, { since })).toMatchObject({ unchanged: true })
    await saveHandoff(db, owner.id, workspace.id, task.id, { done: ['Logout added'], files: [], remaining: [], risks: [] })
    expect(await ops.getTaskContext(db, auth, task.ref, { since })).toMatchObject({ handoff: { done: ['Logout added'] }, comments: [], commentCount: 3 })
  })

  it('compares dates, not text: a comment of the same second is kept only when written after the handoff', async () => {
    const { owner, workspace, auth, ownerAuth, task } = await setup()
    await ops.addComment(db, ownerAuth, task.ref, 'Same second, before')
    await saveHandoff(db, owner.id, workspace.id, task.id, { done: ['Spec written'], files: [], remaining: [], risks: [] })
    await ops.addComment(db, ownerAuth, task.ref, 'Same second, after')
    await db.update(taskHandoffs).set({ updatedAt: new Date('2026-11-29T10:00:12.345Z') }).where(eq(taskHandoffs.taskId, task.id))
    await db.update(comments).set({ createdAt: new Date('2026-11-29T10:00:12.000Z') }).where(eq(comments.body, 'Same second, before'))
    await db.update(comments).set({ createdAt: new Date('2026-11-29T10:00:12.500Z') }).where(eq(comments.body, 'Same second, after'))

    expect(await ops.getTaskContext(db, auth, task.ref)).toMatchObject({ comments: [{ body: 'Same second, after' }] })
  })

  it('lets a member rewrite the handoff and signs it, refuses a viewer and hides it from another workspace', async () => {
    const { owner, workspace, task } = await setup()
    const saved = await saveHandoff(db, owner.id, workspace.id, task.id, { done: ['Spec written'], files: [], remaining: ['Code it'], risks: [] })
    expect(saved).toMatchObject({ done: ['Spec written'], remaining: ['Code it'], authorId: owner.id, authorIsAgent: false })

    const member = await addTestMember(db, workspace.id, 'member')
    await saveHandoff(db, member.id, workspace.id, task.id, { done: ['Spec written', 'API done'], files: ['server/api.ts'], remaining: [], risks: [] })
    expect(await getHandoff(db, owner.id, workspace.id, task.id)).toMatchObject({ done: ['Spec written', 'API done'], remaining: [], authorId: member.id })

    const viewer = await addTestMember(db, workspace.id, 'viewer')
    await expect(saveHandoff(db, viewer.id, workspace.id, task.id, { done: ['x'], files: [], remaining: [], risks: [] })).rejects.toMatchObject({ status: 403 })

    const stranger = await createTestUser(db)
    const elsewhere = await createTestWorkspace(db, stranger.id)
    await expect(getHandoff(db, stranger.id, elsewhere.id, task.id)).rejects.toMatchObject({ status: 404 })
  })
})
