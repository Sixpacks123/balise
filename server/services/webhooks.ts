import { randomBytes } from 'node:crypto'
import { and, asc, desc, eq, inArray, lte, ne, notInArray } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { CreateWebhookInput, UpdateWebhookInput } from '#shared/schemas/webhooks'
import type { Db, Tx } from '../db'
import { members, notifications, projects, webhookDeliveries, webhooks } from '../db/schema'
import { requireRole } from './access'
import { logActivity } from './activity'
import { notifyUser } from './notifications'
import { decryptSecret, encryptSecret } from './two-factor'
import { assertDeliverable, postJson, signPayload, TIMEOUT_MS, type PostResult } from './webhook-http'

export type WebhookConfig = {
  /** Encryption key of the secrets, hex */
  key: string
  /** Hosts allowed even when they resolve to a private address */
  allowedHosts: string[]
}

type Webhook = typeof webhooks.$inferSelect
type Delivery = typeof webhookDeliveries.$inferSelect

/** Delay before each retry: a delivery is tried at most 6 times over about 9 hours. */
export const RETRY_DELAYS_MS = [60_000, 5 * 60_000, 30 * 60_000, 2 * 3600_000, 6 * 3600_000]
/** Deliveries failed after every retry, in a row, before the webhook is disabled */
export const DISABLE_AFTER = 5
const KEPT_DELIVERIES = 50
const LEASE_MS = 5 * 60_000

const webhookColumns = {
  id: webhooks.id,
  name: webhooks.name,
  url: webhooks.url,
  events: webhooks.events,
  projectIds: webhooks.projectIds,
  enabled: webhooks.enabled,
  failureCount: webhooks.failureCount,
  disabledReason: webhooks.disabledReason,
  createdAt: webhooks.createdAt
}

const deliveryColumns = {
  id: webhookDeliveries.id,
  event: webhookDeliveries.event,
  payload: webhookDeliveries.payload,
  status: webhookDeliveries.status,
  attempts: webhookDeliveries.attempts,
  nextAttemptAt: webhookDeliveries.nextAttemptAt,
  responseStatus: webhookDeliveries.responseStatus,
  durationMs: webhookDeliveries.durationMs,
  error: webhookDeliveries.error,
  createdAt: webhookDeliveries.createdAt,
  deliveredAt: webhookDeliveries.deliveredAt
}

function generateSecret() {
  return `whsec_${randomBytes(32).toString('base64url')}`
}

async function assertProjects(db: Db, workspaceId: string, projectIds: string[]) {
  if (!projectIds.length) {
    return
  }
  const found = await db.select({ id: projects.id }).from(projects).where(and(eq(projects.workspaceId, workspaceId), inArray(projects.id, projectIds)))
  if (found.length !== new Set(projectIds).size) {
    throw createError({ status: 400, message: 'Unknown project' })
  }
}

async function findWebhook(db: Db, workspaceId: string, webhookId: string) {
  const [webhook] = await db.select().from(webhooks).where(and(eq(webhooks.workspaceId, workspaceId), eq(webhooks.id, webhookId)))
  if (!webhook) {
    throw createError({ status: 404, message: 'Webhook not found' })
  }
  return webhook
}

export async function listWebhooks(db: Db, actorId: string, workspaceId: string) {
  await requireRole(db, workspaceId, actorId, 'admin')
  return db.select(webhookColumns).from(webhooks).where(eq(webhooks.workspaceId, workspaceId)).orderBy(asc(webhooks.createdAt))
}

/** The secret is returned here and by renewWebhookSecret only. */
export async function createWebhook(db: Db, actorId: string, workspaceId: string, config: WebhookConfig, input: CreateWebhookInput) {
  await requireRole(db, workspaceId, actorId, 'admin')
  const projectIds = input.projectIds ?? []
  await assertProjects(db, workspaceId, projectIds)
  await assertDeliverable(input.url, config.allowedHosts)
  const secret = generateSecret()
  const webhook = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(webhooks)
      .values({ workspaceId, name: input.name, url: input.url, events: [...new Set(input.events)], projectIds, secretEncrypted: encryptSecret(config.key, secret), createdById: actorId })
      .returning(webhookColumns)
    await logActivity(tx, { workspaceId, actorId, entityType: 'webhook', entityId: row!.id, action: 'created', data: { name: row!.name } })
    return row!
  })
  return { ...webhook, secret }
}

export async function updateWebhook(db: Db, actorId: string, workspaceId: string, config: WebhookConfig, webhookId: string, input: UpdateWebhookInput) {
  await requireRole(db, workspaceId, actorId, 'admin')
  const before = await findWebhook(db, workspaceId, webhookId)
  if (input.projectIds) {
    await assertProjects(db, workspaceId, input.projectIds)
  }
  if (input.url) {
    await assertDeliverable(input.url, config.allowedHosts)
  }
  const { events, ...fields } = input
  const enabling = input.enabled === true && !before.enabled
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(webhooks)
      .set({
        ...fields,
        ...(events && { events: [...new Set(events)] }),
        // A webhook turned back on starts from now rather than replaying what happened while it was off.
        ...(enabling && { failureCount: 0, disabledReason: null, cursorAt: new Date() })
      })
      .where(and(eq(webhooks.workspaceId, workspaceId), eq(webhooks.id, webhookId)))
      .returning(webhookColumns)
    await logActivity(tx, { workspaceId, actorId, entityType: 'webhook', entityId: webhookId, action: 'updated', data: { name: row!.name, fields: Object.keys(input) } })
    return row!
  })
}

export async function renewWebhookSecret(db: Db, actorId: string, workspaceId: string, config: WebhookConfig, webhookId: string) {
  await requireRole(db, workspaceId, actorId, 'admin')
  const webhook = await findWebhook(db, workspaceId, webhookId)
  const secret = generateSecret()
  await db.transaction(async (tx) => {
    await tx.update(webhooks).set({ secretEncrypted: encryptSecret(config.key, secret) }).where(and(eq(webhooks.workspaceId, workspaceId), eq(webhooks.id, webhookId)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'webhook', entityId: webhookId, action: 'secret_renewed', data: { name: webhook.name } })
  })
  return { secret }
}

export async function deleteWebhook(db: Db, actorId: string, workspaceId: string, webhookId: string) {
  await requireRole(db, workspaceId, actorId, 'admin')
  const webhook = await findWebhook(db, workspaceId, webhookId)
  await db.transaction(async (tx) => {
    await tx.delete(webhooks).where(and(eq(webhooks.workspaceId, workspaceId), eq(webhooks.id, webhookId)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'webhook', entityId: webhookId, action: 'deleted', data: { name: webhook.name } })
  })
}

export async function listDeliveries(db: Db, actorId: string, workspaceId: string, webhookId: string) {
  await requireRole(db, workspaceId, actorId, 'admin')
  await findWebhook(db, workspaceId, webhookId)
  return db
    .select(deliveryColumns)
    .from(webhookDeliveries)
    .where(and(eq(webhookDeliveries.workspaceId, workspaceId), eq(webhookDeliveries.webhookId, webhookId)))
    .orderBy(desc(webhookDeliveries.createdAt))
    .limit(KEPT_DELIVERIES)
}

async function send(config: WebhookConfig, webhook: Webhook, delivery: Pick<Delivery, 'id' | 'event' | 'payload'>): Promise<PostResult> {
  let secret: string
  try {
    secret = decryptSecret(config.key, webhook.secretEncrypted)
  } catch {
    return { status: null, durationMs: 0, error: 'Cannot read the webhook secret' }
  }
  const body = JSON.stringify(delivery.payload)
  const timestamp = Math.floor(Date.now() / 1000)
  return postJson(webhook.url, body, {
    'x-balise-event': delivery.event,
    'x-balise-delivery': delivery.id,
    'x-balise-timestamp': String(timestamp),
    'x-balise-signature': signPayload(secret, timestamp, body)
  }, config.allowedHosts)
}

async function pruneDeliveries(db: Db | Tx, webhookId: string) {
  const kept = db.select({ id: webhookDeliveries.id }).from(webhookDeliveries).where(eq(webhookDeliveries.webhookId, webhookId)).orderBy(desc(webhookDeliveries.createdAt)).limit(KEPT_DELIVERIES)
  await db.delete(webhookDeliveries).where(and(eq(webhookDeliveries.webhookId, webhookId), ne(webhookDeliveries.status, 'pending'), notInArray(webhookDeliveries.id, kept)))
}

/** Test and resend: one attempt, now, without retries and without counting towards disabling. */
async function sendNow(db: Db, config: WebhookConfig, webhook: Webhook, event: string, payload: Record<string, unknown>) {
  const [delivery] = await db.insert(webhookDeliveries).values({ workspaceId: webhook.workspaceId, webhookId: webhook.id, event, payload }).returning()
  const result = await send(config, webhook, delivery!)
  const [row] = await db
    .update(webhookDeliveries)
    .set({ status: result.error ? 'failed' : 'success', attempts: 1, responseStatus: result.status, durationMs: result.durationMs, error: result.error, deliveredAt: result.error ? null : new Date() })
    .where(eq(webhookDeliveries.id, delivery!.id))
    .returning(deliveryColumns)
  await pruneDeliveries(db, webhook.id)
  return row!
}

export async function testWebhook(db: Db, actorId: string, workspaceId: string, config: WebhookConfig, webhookId: string) {
  await requireRole(db, workspaceId, actorId, 'admin')
  const webhook = await findWebhook(db, workspaceId, webhookId)
  return sendNow(db, config, webhook, 'ping', { event: 'ping', at: new Date().toISOString(), webhook: webhook.name })
}

export async function resendDelivery(db: Db, actorId: string, workspaceId: string, config: WebhookConfig, webhookId: string, deliveryId: string) {
  await requireRole(db, workspaceId, actorId, 'admin')
  const webhook = await findWebhook(db, workspaceId, webhookId)
  const [delivery] = await db
    .select({ event: webhookDeliveries.event, payload: webhookDeliveries.payload })
    .from(webhookDeliveries)
    .where(and(eq(webhookDeliveries.workspaceId, workspaceId), eq(webhookDeliveries.webhookId, webhookId), eq(webhookDeliveries.id, deliveryId)))
  if (!delivery) {
    throw createError({ status: 404, message: 'Delivery not found' })
  }
  return sendNow(db, config, webhook, delivery.event, delivery.payload)
}

async function disableWebhook(db: Db, webhook: Webhook, reason: string) {
  await db.transaction(async (tx) => {
    await tx.update(webhooks).set({ enabled: false, disabledReason: reason }).where(eq(webhooks.id, webhook.id))
    await tx
      .update(webhookDeliveries)
      .set({ status: 'failed', nextAttemptAt: null, error: 'Webhook disabled' })
      .where(and(eq(webhookDeliveries.webhookId, webhook.id), eq(webhookDeliveries.status, 'pending')))
    const admins = await tx
      .select({ userId: members.userId })
      .from(members)
      .where(and(eq(members.workspaceId, webhook.workspaceId), inArray(members.role, ['owner', 'admin'])))
    if (admins.length) {
      const key = `webhook_disabled:${webhook.id}:${Date.now()}`
      await tx.insert(notifications).values(admins.map(({ userId }) => ({ workspaceId: webhook.workspaceId, userId, webhookId: webhook.id, kind: 'webhook_disabled' as const, key }))).onConflictDoNothing()
      for (const { userId } of admins) {
        await notifyUser(tx, webhook.workspaceId, userId)
      }
    }
    await logActivity(tx, { workspaceId: webhook.workspaceId, actorId: null, entityType: 'webhook', entityId: webhook.id, action: 'disabled', data: { name: webhook.name } })
  })
  await pruneDeliveries(db, webhook.id)
}

async function recordAttempt(db: Db, webhook: Webhook, delivery: Delivery, result: PostResult, now: Date) {
  const attempts = delivery.attempts + 1
  const outcome = { attempts, responseStatus: result.status, durationMs: result.durationMs, error: result.error }
  if (!result.error) {
    await db.update(webhookDeliveries).set({ ...outcome, status: 'success', nextAttemptAt: null, deliveredAt: now }).where(eq(webhookDeliveries.id, delivery.id))
    await db.update(webhooks).set({ failureCount: 0 }).where(eq(webhooks.id, webhook.id))
    webhook.failureCount = 0
    return 'success'
  }
  const delay = RETRY_DELAYS_MS[attempts - 1]
  if (delay !== undefined) {
    await db.update(webhookDeliveries).set({ ...outcome, nextAttemptAt: new Date(now.getTime() + delay) }).where(eq(webhookDeliveries.id, delivery.id))
    return 'retry'
  }
  await db.update(webhookDeliveries).set({ ...outcome, status: 'failed', nextAttemptAt: null }).where(eq(webhookDeliveries.id, delivery.id))
  const [row] = await db.update(webhooks).set({ failureCount: webhook.failureCount + 1 }).where(eq(webhooks.id, webhook.id)).returning()
  webhook.failureCount = row!.failureCount
  if (row!.failureCount >= DISABLE_AFTER) {
    await disableWebhook(db, row!, `${DISABLE_AFTER} deliveries failed in a row: ${result.error}`)
  }
  return 'failed'
}

/**
 * Sends the due deliveries of enabled webhooks: in order within a webhook, webhooks in parallel.
 * Stops before the lease ends, so that another run never sends a delivery that is still being sent here.
 */
export async function sendDueDeliveries(db: Db, config: WebhookConfig, now = new Date()) {
  const deadline = Date.now() + LEASE_MS - 2 * TIMEOUT_MS
  const claimable = db
    .select({ id: webhookDeliveries.id })
    .from(webhookDeliveries)
    .innerJoin(webhooks, and(eq(webhooks.id, webhookDeliveries.webhookId), eq(webhooks.enabled, true)))
    .where(and(eq(webhookDeliveries.status, 'pending'), lte(webhookDeliveries.nextAttemptAt, now)))
    .orderBy(asc(webhookDeliveries.createdAt))
    .limit(200)
    .for('update', { of: webhookDeliveries, skipLocked: true })
  const claimed = await db
    .update(webhookDeliveries)
    .set({ nextAttemptAt: new Date(now.getTime() + LEASE_MS) })
    .where(inArray(webhookDeliveries.id, claimable))
    .returning()
  const hooks = claimed.length ? await db.select().from(webhooks).where(inArray(webhooks.id, [...new Set(claimed.map(d => d.webhookId))])) : []
  const counts = { success: 0, retry: 0, failed: 0 }
  const unsent: string[] = []
  await Promise.all(hooks.map(async (webhook) => {
    const queue = claimed.filter(d => d.webhookId === webhook.id).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    for (const [index, delivery] of queue.entries()) {
      if (!webhook.enabled) {
        break
      }
      if (Date.now() > deadline) {
        unsent.push(...queue.slice(index).map(d => d.id))
        break
      }
      const outcome = await recordAttempt(db, webhook, delivery, await send(config, webhook, delivery), now)
      counts[outcome]++
      if (webhook.failureCount >= DISABLE_AFTER) {
        webhook.enabled = false
      }
    }
    await pruneDeliveries(db, webhook.id)
  }))
  if (unsent.length) {
    await db.update(webhookDeliveries).set({ nextAttemptAt: now }).where(and(inArray(webhookDeliveries.id, unsent), eq(webhookDeliveries.status, 'pending')))
  }
  return counts
}
