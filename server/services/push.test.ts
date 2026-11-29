import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { pushSubscriptionSchema } from '#shared/schemas/push'
import type { CreateTaskInput } from '#shared/schemas/tasks'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { members, notifications, projects, pushSubscriptions, sessions, webhooks } from '../db/schema'
import { createReminder, sendReminders } from './notifications'
import { createProject } from './projects'
import { getPushSubscription, sendPendingPushes, subscribePush, unsubscribePush } from './push'
import { createSession, revokeSession } from './sessions'
import { createTask } from './tasks'
import { sendPush } from './web-push'

vi.mock('./web-push', () => ({ sendPush: vi.fn() }))

const db = useTestDb()
const vapid = { publicKey: 'public', privateKey: 'private', subject: 'mailto:admin@balise.local' }
const base: Omit<CreateTaskInput, 'projectId' | 'title'> = { parentId: null, description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: [] }
const keys = { p256dh: `B${'A'.repeat(86)}`, auth: 'A'.repeat(22) }

function subscription(locale: 'en' | 'fr' = 'en') {
  return { endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`, keys, locale } as const
}

function newSession(userId: string) {
  return createSession(db, userId, { ip: null, userAgent: null }, 30)
}

async function setup() {
  const user = await createTestUser(db)
  return { user, sessionId: await newSession(user.id) }
}

async function setupTask(key: string, input: Partial<CreateTaskInput> = {}) {
  const { user, sessionId } = await setup()
  const workspace = await createTestWorkspace(db, user.id)
  const project = await createProject(db, user.id, workspace.id, { key, name: key, description: '' })
  const task = await createTask(db, user.id, workspace.id, { ...base, projectId: project.id, title: 'Call the client', ...input })
  return { user, sessionId, workspace, project, task }
}

async function subscribedMember(workspaceId: string, role: 'member' | 'admin' = 'member') {
  const user = await addTestMember(db, workspaceId, role)
  const input = subscription()
  await subscribePush(db, user.id, await newSession(user.id), input)
  return { user, endpoint: input.endpoint }
}

function pushesTo(endpoint: string) {
  return vi.mocked(sendPush).mock.calls.filter(([target]) => target.endpoint === endpoint).map(([, payload]) => payload)
}

beforeEach(() => {
  vi.mocked(sendPush).mockReset().mockResolvedValue(201)
})

describe('push subscriptions', () => {
  it('accept only the push services of the browsers and well-formed keys', () => {
    expect(pushSubscriptionSchema.safeParse(subscription()).success).toBe(true)
    expect(pushSubscriptionSchema.safeParse({ ...subscription(), endpoint: 'https://127.0.0.1/push' }).success).toBe(false)
    expect(pushSubscriptionSchema.safeParse({ ...subscription(), endpoint: 'http://fcm.googleapis.com/x' }).success).toBe(false)
    expect(pushSubscriptionSchema.safeParse({ ...subscription(), keys: { ...keys, p256dh: `A${'A'.repeat(86)}` } }).success).toBe(false)
    expect(pushSubscriptionSchema.safeParse({ ...subscription(), keys: { ...keys, auth: 'short' } }).success).toBe(false)
  })

  it('are one per session', async () => {
    const { user, sessionId } = await setup()
    const other = await newSession(user.id)
    const first = subscription()
    await subscribePush(db, user.id, sessionId, first)
    expect(await getPushSubscription(db, user.id, sessionId)).toEqual({ endpoint: first.endpoint, locale: 'en' })
    expect(await getPushSubscription(db, user.id, other)).toBeNull()

    const second = subscription('fr')
    await subscribePush(db, user.id, sessionId, second)
    expect(await getPushSubscription(db, user.id, sessionId)).toEqual({ endpoint: second.endpoint, locale: 'fr' })

    await unsubscribePush(db, user.id, second.endpoint)
    expect(await getPushSubscription(db, user.id, sessionId)).toBeNull()
  })

  it('move to whoever signs in next on the browser', async () => {
    const first = await setup()
    const second = await setup()
    const input = subscription()
    await subscribePush(db, first.user.id, first.sessionId, input)
    await subscribePush(db, second.user.id, second.sessionId, input)
    expect(await getPushSubscription(db, first.user.id, first.sessionId)).toBeNull()
    expect(await getPushSubscription(db, second.user.id, second.sessionId)).toMatchObject({ endpoint: input.endpoint })

    await unsubscribePush(db, first.user.id, input.endpoint)
    expect(await getPushSubscription(db, second.user.id, second.sessionId)).toMatchObject({ endpoint: input.endpoint })
  })

  it('are removed when signing out', async () => {
    const { user, sessionId } = await setup()
    await subscribePush(db, user.id, sessionId, subscription())
    await revokeSession(db, user.id, sessionId)
    expect(await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, user.id))).toEqual([])
  })
})

describe('sending pushes', () => {
  it('sends a new notification once, in the language of each browser', async () => {
    const { user, sessionId, workspace, task } = await setupTask('PSH')
    const en = subscription('en')
    const fr = subscription('fr')
    await subscribePush(db, user.id, sessionId, en)
    await subscribePush(db, user.id, await newSession(user.id), fr)
    await createReminder(db, user.id, workspace.id, task.id, new Date(Date.now() - 1000))
    await sendReminders(db)

    await sendPendingPushes(db, vapid)
    await sendPendingPushes(db, vapid)

    const url = `/projects/PSH/tasks/1?workspace=${workspace.id}`
    expect(pushesTo(en.endpoint)).toEqual([{ tag: expect.any(String), title: 'PSH-1 Call the client', body: 'Reminder', url }])
    expect(pushesTo(fr.endpoint)).toEqual([{ tag: expect.any(String), title: 'PSH-1 Call the client', body: 'Rappel', url }])
    expect(vi.mocked(sendPush).mock.calls[0]![2]).toBe(vapid)
  })

  it('formats the due date in the language of the browser', async () => {
    const { user, sessionId, workspace, task } = await setupTask('DUE', { dueDate: '2026-12-03' })
    const input = subscription('fr')
    await subscribePush(db, user.id, sessionId, input)
    await db.insert(notifications).values({ workspaceId: workspace.id, userId: user.id, taskId: task.id, kind: 'due', key: `due:${task.id}` })

    await sendPendingPushes(db, vapid)

    expect(pushesTo(input.endpoint)).toMatchObject([{ title: 'DUE-1 Call the client', body: 'Échéance le 3 déc. 2026' }])
  })

  it('marks old notifications without sending them', async () => {
    const { user, sessionId, workspace, task } = await setupTask('OLD')
    const input = subscription()
    await subscribePush(db, user.id, sessionId, input)
    await db.insert(notifications).values({ workspaceId: workspace.id, userId: user.id, taskId: task.id, kind: 'reminder', key: 'old' })

    await sendPendingPushes(db, vapid, new Date(Date.now() + 2 * 3600_000))
    await sendPendingPushes(db, vapid)

    expect(pushesTo(input.endpoint)).toEqual([])
  })

  it('skips expired sessions and forgets rejected subscriptions', async () => {
    const { user, sessionId, workspace, task } = await setupTask('EXP')
    const expired = subscription()
    const rejected = subscription()
    const expiredSession = await newSession(user.id)
    await subscribePush(db, user.id, expiredSession, expired)
    await db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(sessions.id, expiredSession))
    await subscribePush(db, user.id, sessionId, rejected)
    await db.insert(notifications).values({ workspaceId: workspace.id, userId: user.id, taskId: task.id, kind: 'reminder', key: 'rejected' })

    vi.mocked(sendPush).mockResolvedValue(403)
    await sendPendingPushes(db, vapid)

    expect(pushesTo(expired.endpoint)).toEqual([])
    expect(pushesTo(rejected.endpoint)).toHaveLength(1)
    expect(await getPushSubscription(db, user.id, sessionId)).toBeNull()
  })

  it('sends only what the user may still see', async () => {
    const { workspace, project, task } = await setupTask('PRV')
    const outsider = await subscribedMember(workspace.id)
    const former = await subscribedMember(workspace.id, 'admin')
    const admin = await subscribedMember(workspace.id, 'admin')
    const [webhook] = await db.insert(webhooks).values({ workspaceId: workspace.id, name: 'CI', url: 'https://ci.example.com', events: ['task.created'], secretEncrypted: 'x' }).returning()
    await db.update(projects).set({ isPrivate: true }).where(eq(projects.id, project.id))
    await db.delete(members).where(eq(members.userId, former.user.id))
    await db.insert(notifications).values([
      { workspaceId: workspace.id, userId: outsider.user.id, taskId: task.id, kind: 'reminder', key: 'private' },
      { workspaceId: workspace.id, userId: outsider.user.id, webhookId: webhook!.id, kind: 'webhook_disabled', key: 'webhook' },
      { workspaceId: workspace.id, userId: former.user.id, webhookId: webhook!.id, kind: 'webhook_disabled', key: 'former' },
      { workspaceId: workspace.id, userId: admin.user.id, webhookId: webhook!.id, kind: 'webhook_disabled', key: 'admin' }
    ])

    await sendPendingPushes(db, vapid)
    await sendPendingPushes(db, vapid)

    expect(pushesTo(outsider.endpoint)).toEqual([])
    expect(pushesTo(former.endpoint)).toEqual([])
    expect(pushesTo(admin.endpoint)).toMatchObject([{ title: 'CI', url: `/settings/webhooks?workspace=${workspace.id}` }])
  })
})
