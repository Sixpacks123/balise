import { createHmac } from 'node:crypto'
import { createServer, type IncomingHttpHeaders } from 'node:http'
import type { AddressInfo } from 'node:net'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { taskInput } from '../../test/gitlab'
import { webhookDeliveries, webhooks } from '../db/schema'
import { queueWebhookDeliveries } from '../v1/webhook-events'
import { listNotifications } from './notifications'
import { createProject } from './projects'
import { addComment } from './comments'
import { createTask, deleteTask, updateTask } from './tasks'
import { restoreTasks } from './trash'
import { assertDeliverable, isBlockedAddress, postJson } from './webhook-http'
import {
  createWebhook, DISABLE_AFTER, listDeliveries, listWebhooks, RETRY_DELAYS_MS, resendDelivery, sendDueDeliveries, testWebhook, updateWebhook, type WebhookConfig
} from './webhooks'

const db = useTestDb()

const received: { headers: IncomingHttpHeaders, body: string }[] = []
let responseStatus = 200
const server = createServer((request, response) => {
  let body = ''
  request.on('data', (chunk) => {
    body += chunk
  })
  request.on('end', () => {
    received.push({ headers: request.headers, body })
    response.statusCode = responseStatus
    response.end()
  })
})
let url = ''

beforeAll(async () => {
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/hook`
})
afterAll(() => {
  server.close()
})

const config: WebhookConfig = { key: 'a'.repeat(64), allowedHosts: ['127.0.0.1'] }
const later = (ms: number) => new Date(Date.now() + ms)

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'BAL', name: 'Balise', description: '' })
  return { owner, workspace, project }
}

function deliveriesOf(webhookId: string) {
  return db.select().from(webhookDeliveries).where(eq(webhookDeliveries.webhookId, webhookId)).orderBy(webhookDeliveries.createdAt)
}

describe('webhooks', () => {
  it('signs the body with the secret, shown only at creation', async () => {
    const { owner, workspace } = await setup()
    const webhook = await createWebhook(db, owner.id, workspace.id, config, { name: 'n8n', url, events: ['task.created'] })
    expect(webhook.secret).toMatch(/^whsec_/)
    expect(JSON.stringify(await listWebhooks(db, owner.id, workspace.id))).not.toContain(webhook.secret)

    received.length = 0
    responseStatus = 200
    const delivery = await testWebhook(db, owner.id, workspace.id, config, webhook.id)

    expect(delivery).toMatchObject({ event: 'ping', status: 'success', responseStatus: 200, attempts: 1 })
    const [request] = received
    expect(JSON.parse(request!.body)).toMatchObject({ event: 'ping', webhook: 'n8n' })
    expect(request!.headers['x-balise-event']).toBe('ping')
    expect(request!.headers['x-balise-delivery']).toBe(delivery.id)
    const timestamp = request!.headers['x-balise-timestamp'] as string
    expect(Math.abs(Number(timestamp) - Date.now() / 1000)).toBeLessThan(60)
    expect(request!.headers['x-balise-signature']).toBe(`sha256=${createHmac('sha256', webhook.secret).update(`${timestamp}.${request!.body}`).digest('hex')}`)
  })

  it('records an unreadable secret as a failed attempt', async () => {
    const { owner, workspace } = await setup()
    const webhook = await createWebhook(db, owner.id, workspace.id, config, { name: 'Rotated key', url, events: ['task.created'] })
    const delivery = await testWebhook(db, owner.id, workspace.id, { ...config, key: 'b'.repeat(64) }, webhook.id)
    expect(delivery).toMatchObject({ status: 'failed', responseStatus: null, error: 'Cannot read the webhook secret' })
  })

  it('answers 404 for a webhook or a delivery of another workspace', async () => {
    const { owner, workspace } = await setup()
    const webhook = await createWebhook(db, owner.id, workspace.id, config, { name: 'Mine', url, events: ['task.created'] })
    const delivery = await testWebhook(db, owner.id, workspace.id, config, webhook.id)
    const other = await setup()
    await expect(updateWebhook(db, other.owner.id, other.workspace.id, config, webhook.id, { name: 'Theirs' })).rejects.toMatchObject({ status: 404 })
    await expect(listDeliveries(db, other.owner.id, other.workspace.id, webhook.id)).rejects.toMatchObject({ status: 404 })
    await expect(resendDelivery(db, other.owner.id, other.workspace.id, config, webhook.id, delivery.id)).rejects.toMatchObject({ status: 404 })
    const second = await createWebhook(db, other.owner.id, other.workspace.id, config, { name: 'Theirs', url, events: ['task.created'] })
    await expect(resendDelivery(db, other.owner.id, other.workspace.id, config, second.id, delivery.id)).rejects.toMatchObject({ status: 404 })
  })

  it('sends a delivery once when two runs overlap', async () => {
    const { owner, workspace, project } = await setup()
    const webhook = await createWebhook(db, owner.id, workspace.id, config, { name: 'Once', url, events: ['task.created'] })
    await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: project.id, title: 'Single' })
    await queueWebhookDeliveries(db, later(60_000))
    const [queued] = await deliveriesOf(webhook.id)

    received.length = 0
    responseStatus = 200
    const now = later(60_000)
    await Promise.all([sendDueDeliveries(db, config, now), sendDueDeliveries(db, config, now)])
    expect(received.filter(r => r.headers['x-balise-delivery'] === queued!.id)).toHaveLength(1)
  })

  it('is managed by admins only', async () => {
    const { workspace } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    await expect(listWebhooks(db, member.id, workspace.id)).rejects.toMatchObject({ status: 403 })
    await expect(createWebhook(db, member.id, workspace.id, config, { name: 'x', url, events: ['task.created'] })).rejects.toMatchObject({ status: 403 })
  })

  it('refuses private, loopback and metadata addresses unless allowed', async () => {
    const { owner, workspace } = await setup()
    const strict: WebhookConfig = { ...config, allowedHosts: [] }
    for (const target of ['http://127.0.0.1/hook', 'http://localhost/hook', 'http://169.254.169.254/latest/meta-data', 'http://10.1.2.3/', 'http://[::1]/', 'http://[::ffff:127.0.0.1]/', 'http://[fd00:ec2::254]/']) {
      await expect(createWebhook(db, owner.id, workspace.id, strict, { name: 'x', url: target, events: ['task.created'] })).rejects.toMatchObject({ status: 400 })
    }
    expect(isBlockedAddress('192.168.1.10')).toBe(true)
    expect(isBlockedAddress('93.184.215.14')).toBe(false)
    expect(isBlockedAddress('2606:4700::1111')).toBe(false)
    expect(isBlockedAddress('::ffff:10.0.0.1')).toBe(true)
    await expect(assertDeliverable(url, ['127.0.0.1'])).resolves.toBeUndefined()

    expect(await postJson(url, '{}', {}, [])).toMatchObject({ status: null, error: 'Address not allowed' })
    expect(await postJson(url.replace('127.0.0.1', 'localhost'), '{}', {}, [])).toMatchObject({ status: null, error: 'Address not allowed' })
  })

  it('queues the chosen events of the chosen projects, in the compact form of the API', async () => {
    const { owner, workspace, project } = await setup()
    const other = await createProject(db, owner.id, workspace.id, { key: 'OPS', name: 'Ops', description: '' })
    const webhook = await createWebhook(db, owner.id, workspace.id, config, { name: 'Teams', url, events: ['task.created', 'task.done'], projectIds: [project.id] })

    const task = await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: project.id, title: 'Ship webhooks' })
    await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: other.id, title: 'Elsewhere' })
    await updateTask(db, owner.id, workspace.id, task.id, { title: 'Ship outgoing webhooks' })
    await updateTask(db, owner.id, workspace.id, task.id, { status: 'done' })

    expect(await queueWebhookDeliveries(db, new Date())).toBe(0)
    await queueWebhookDeliveries(db, later(60_000))
    const queued = await deliveriesOf(webhook.id)
    expect(queued.map(d => d.event)).toEqual(['task.created', 'task.done'])
    expect(queued[0]!.payload).toMatchObject({ event: 'task.created', actor: owner.email, task: { ref: 'BAL-1', title: 'Ship outgoing webhooks', status: 'done' } })
    expect(queued[1]!.payload).toMatchObject({ event: 'task.done', changes: ['status'] })

    await queueWebhookDeliveries(db, later(60_000))
    expect(await deliveriesOf(webhook.id)).toHaveLength(2)

    received.length = 0
    responseStatus = 204
    await sendDueDeliveries(db, config, later(60_000))
    expect(received.filter(r => r.headers['x-balise-delivery'] && queued.some(d => d.id === r.headers['x-balise-delivery'])).map(r => JSON.parse(r.body).event)).toEqual(['task.created', 'task.done'])
    expect((await listDeliveries(db, owner.id, workspace.id, webhook.id)).map(d => d.status)).toEqual(['success', 'success'])
  })

  it('describes comments and deleted tasks', async () => {
    const { owner, workspace, project } = await setup()
    const webhook = await createWebhook(db, owner.id, workspace.id, config, { name: 'Bot', url, events: ['comment.created', 'task.deleted'], projectIds: [project.id] })
    const task = await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: project.id, title: 'Talk' })
    await addComment(db, owner.id, workspace.id, task.id, 'Looks good')
    await deleteTask(db, owner.id, workspace.id, task.id)
    const kept = await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: project.id, title: 'Kept' })
    await addComment(db, owner.id, workspace.id, kept.id, 'Still here')
    await queueWebhookDeliveries(db, later(60_000))

    expect((await deliveriesOf(webhook.id)).map(d => d.payload)).toMatchObject([
      { event: 'task.deleted', task: { ref: 'BAL-1', title: 'Talk' } },
      { event: 'comment.created', task: { ref: 'BAL-2' }, comment: { body: 'Still here', author: 'Test' } }
    ])
  })

  it('sends task.deleted for each task going to the trash, and task.restored when they come back', async () => {
    const { owner, workspace, project } = await setup()
    const webhook = await createWebhook(db, owner.id, workspace.id, config, { name: 'Bot', url, events: ['task.deleted', 'task.restored'], projectIds: [project.id] })
    const parent = await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: project.id, title: 'Parent' })
    await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: project.id, title: 'Child', parentId: parent.id })
    await deleteTask(db, owner.id, workspace.id, parent.id)
    await restoreTasks(db, owner.id, workspace.id, [parent.id])
    await queueWebhookDeliveries(db, later(60_000))

    const payloads = (await deliveriesOf(webhook.id)).map(d => d.payload as { event: string, task: { ref: string } })
    expect(payloads.map(p => `${p.event} ${p.task.ref}`).sort()).toEqual(['task.deleted BAL-1', 'task.deleted BAL-2', 'task.restored BAL-1', 'task.restored BAL-2'])
    expect(payloads.find(p => p.event === 'task.restored')).toMatchObject({ task: { status: 'todo' } })
  })

  it('retries with backoff, then disables the webhook and notifies the admins', async () => {
    const { owner, workspace, project } = await setup()
    const admin = await addTestMember(db, workspace.id, 'admin')
    const webhook = await createWebhook(db, owner.id, workspace.id, config, { name: 'Broken', url, events: ['task.created'] })
    await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: project.id, title: 'One' })
    await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: project.id, title: 'Two' })
    await queueWebhookDeliveries(db, later(60_000))

    responseStatus = 500
    let now = later(60_000)
    await sendDueDeliveries(db, config, now)
    const [first] = await deliveriesOf(webhook.id)
    expect(first).toMatchObject({ status: 'pending', attempts: 1, responseStatus: 500, error: 'HTTP 500' })
    expect(first!.nextAttemptAt!.getTime() - now.getTime()).toBe(RETRY_DELAYS_MS[0])

    for (const delay of RETRY_DELAYS_MS) {
      now = new Date(now.getTime() + delay)
      await sendDueDeliveries(db, config, now)
    }
    expect((await deliveriesOf(webhook.id)).map(d => [d.status, d.attempts])).toEqual([['failed', 6], ['failed', 6]])
    const [afterRetries] = await db.select().from(webhooks).where(eq(webhooks.id, webhook.id))
    expect(afterRetries).toMatchObject({ enabled: true, failureCount: 2 })

    await db.update(webhooks).set({ failureCount: DISABLE_AFTER - 1, cursorAt: new Date(Date.now() - 1000) }).where(eq(webhooks.id, webhook.id))
    await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: project.id, title: 'Three' })
    await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: project.id, title: 'Four' })
    await queueWebhookDeliveries(db, later(60_000))
    await db.update(webhookDeliveries).set({ attempts: RETRY_DELAYS_MS.length }).where(and(eq(webhookDeliveries.webhookId, webhook.id), eq(webhookDeliveries.status, 'pending')))
    await sendDueDeliveries(db, config, later(60_000))

    const [disabled] = await db.select().from(webhooks).where(eq(webhooks.id, webhook.id))
    expect(disabled).toMatchObject({ enabled: false, failureCount: DISABLE_AFTER, disabledReason: expect.stringContaining('HTTP 500') })
    expect((await deliveriesOf(webhook.id)).filter(d => d.status === 'pending')).toEqual([])
    for (const user of [owner, admin]) {
      expect(await listNotifications(db, user.id, workspace.id)).toMatchObject([{ kind: 'webhook_disabled', webhook: 'Broken' }])
    }

    const enabled = await updateWebhook(db, owner.id, workspace.id, config, webhook.id, { enabled: true })
    expect(enabled).toMatchObject({ enabled: true, failureCount: 0, disabledReason: null })
  })

  it('resends a delivery with the same payload', async () => {
    const { owner, workspace, project } = await setup()
    const webhook = await createWebhook(db, owner.id, workspace.id, config, { name: 'Script', url, events: ['task.created'] })
    await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: project.id, title: 'Again' })
    await queueWebhookDeliveries(db, later(60_000))
    const [original] = await deliveriesOf(webhook.id)

    responseStatus = 200
    const resent = await resendDelivery(db, owner.id, workspace.id, config, webhook.id, original!.id)
    expect(resent).toMatchObject({ event: 'task.created', status: 'success', payload: original!.payload })
    expect(resent.id).not.toBe(original!.id)
  })
})
