import { randomInt } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import type { CreateTaskInput } from '#shared/schemas/tasks'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { gitlabItems, gitlabLinks, users } from '../db/schema'
import { createProject } from './projects'
import { createTask, updateTask } from './tasks'
import { createTodo, updateTodo } from './todos'
import { getMyWhatsNext, getWhatsNext } from './whats-next'
import { whatsNextQuerySchema } from '#shared/schemas/whats-next'

const db = useTestDb()

const base: Omit<CreateTaskInput, 'projectId' | 'title'> = { parentId: null, description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: [] }
const now = new Date('2026-11-29T09:00:00Z')
const utc = { timeZone: 'UTC' }

async function setup() {
  const me = await createTestUser(db)
  const workspace = await createTestWorkspace(db, me.id)
  const project = await createProject(db, me.id, workspace.id, { key: 'BAL', name: 'Balise', description: '' })
  const task = (title: string, fields: Partial<CreateTaskInput> = {}) => createTask(db, me.id, workspace.id, { ...base, projectId: project.id, title, assigneeId: me.id, ...fields })
  return { me, workspace, project, task }
}

describe('whats next', () => {
  it('lists my tasks that block a colleague, then my late, due and ongoing tasks and to-dos', async () => {
    const { me, workspace, task } = await setup()
    const colleague = await addTestMember(db, workspace.id, 'member')

    const blocker = await task('Blocker', { priority: 'high', dueDate: '2026-11-20' })
    const quiet = await task('Blocks my own task')
    const finishedBlocked = await task('Blocks a done task')
    const waiting = await task('Colleague waits', { assigneeId: colleague.id })
    await updateTask(db, me.id, workspace.id, waiting.id, { blockedByIds: [blocker.id] })
    const mineWaits = await task('Mine waits')
    await updateTask(db, me.id, workspace.id, mineWaits.id, { blockedByIds: [quiet.id] })
    const done = await task('Done', { assigneeId: colleague.id })
    await updateTask(db, me.id, workspace.id, done.id, { blockedByIds: [finishedBlocked.id], status: 'done' })

    await task('Ongoing', { status: 'in_progress' })
    await task('Due today', { dueDate: '2026-11-29' })
    await task('Late', { dueDate: '2026-11-27', priority: 'urgent' })
    await task('Later', { dueDate: '2026-12-10' })
    await task('Not mine', { assigneeId: colleague.id, dueDate: '2026-11-01' })

    await createTodo(db, me.id, workspace.id, { title: 'Call back', notes: '', dueDate: '2026-11-29' })
    await createTodo(db, me.id, workspace.id, { title: 'Tomorrow', notes: '', dueDate: '2026-11-30' })
    const doneTodo = await createTodo(db, me.id, workspace.id, { title: 'Done', notes: '', dueDate: '2026-11-28' })
    await updateTodo(db, me.id, workspace.id, doneTodo.id, { done: true })
    await createTodo(db, colleague.id, workspace.id, { title: 'Theirs', notes: '', dueDate: '2026-11-29' })

    const next = await getWhatsNext(db, me.id, workspace.id, utc, now)
    expect(next.blocking).toEqual([expect.objectContaining({ ref: blocker.ref, blocks: [{ ref: 'BAL-4', title: 'Colleague waits', assignee: colleague.name }] })])
    expect(next.tasks.map(t => [t.title, t.reason])).toEqual([['Late', 'overdue'], ['Due today', 'today'], ['Ongoing', 'in_progress']])
    expect(next.todos.map(t => t.title)).toEqual(['Call back'])
    expect(next).toMatchObject({ gitlabLinked: false, pipelines: [], toReview: [], mergeRequests: [] })

    const outsider = await createTestUser(db)
    await expect(getWhatsNext(db, outsider.id, workspace.id, utc, now)).rejects.toMatchObject({ status: 404 })
  })

  it('lists failed pipelines, merge requests to review and my merge requests that need work', async () => {
    const { me, workspace, project } = await setup()
    const gitlabUserId = randomInt(1, 2 ** 31 - 1)
    await db.update(users).set({ gitlabUserId, gitlabUsername: 'me' }).where(eq(users.id, me.id))
    const [link] = await db.insert(gitlabLinks).values({ workspaceId: workspace.id, projectId: project.id, gitlabProjectId: randomInt(1, 2 ** 31 - 1), path: 'group/balise', webUrl: 'https://gitlab.test/group/balise' }).returning()
    const myAccount = { id: gitlabUserId, username: 'me', name: 'Me' }
    const other = { id: gitlabUserId + 1, username: 'ana', name: 'Ana' }
    const item = (kind: 'merge_request' | 'pipeline', externalId: string, fields: Partial<typeof gitlabItems.$inferInsert>) => ({
      workspaceId: workspace.id, linkId: link!.id, kind, externalId, title: `${kind} ${externalId}`, state: 'opened', url: `https://gitlab.test/${kind}/${externalId}`, updatedAt: new Date('2026-11-28T10:00:00Z'), ...fields
    })
    await db.insert(gitlabItems).values([
      item('merge_request', '1', { ref: 'broken', authorId: gitlabUserId, mergeStatus: 'ci_must_pass' }),
      item('pipeline', '101', { ref: 'broken', state: 'failed' }),
      item('merge_request', '2', { ref: 'conflicted', authorId: gitlabUserId, mergeStatus: 'conflict' }),
      item('merge_request', '3', { ref: 'theirs', authorId: other.id, author: 'ana', reviewers: [myAccount], openedAt: new Date('2026-11-20T10:00:00Z') }),
      item('merge_request', '4', { ref: 'draft', authorId: other.id, reviewers: [myAccount], draft: true }),
      item('merge_request', '5', { ref: 'mergeable', authorId: gitlabUserId, mergeStatus: 'mergeable' }),
      item('pipeline', '102', { ref: 'spike', state: 'failed', author: 'me' }),
      item('pipeline', '103', { ref: 'fixed', state: 'failed', author: 'me', updatedAt: new Date('2026-11-28T09:00:00Z') }),
      item('pipeline', '104', { ref: 'fixed', state: 'success', author: 'ana' }),
      item('pipeline', '105', { ref: 'old', state: 'failed', author: 'me', updatedAt: new Date('2026-11-01T10:00:00Z') }),
      item('pipeline', '106', { ref: 'hers', state: 'failed', author: 'ana' })
    ])

    const next = await getWhatsNext(db, me.id, workspace.id, utc, now)
    expect(next.gitlabLinked).toBe(true)
    expect(next.pipelines.map(p => [p.branch, p.mergeRequest?.iid ?? null]).sort()).toEqual([['broken', 1], ['spike', null]])
    expect(next.toReview).toEqual([expect.objectContaining({ iid: 3, author: 'ana', projectKey: 'BAL', openedAt: new Date('2026-11-20T10:00:00Z') })])
    expect(next.mergeRequests).toEqual([expect.objectContaining({ iid: 2, mergeStatus: 'conflict' })])
  })

  it('gathers every workspace of the user, most urgent first', async () => {
    const first = await setup()
    const second = await createTestWorkspace(db, first.me.id)
    const ops = await createProject(db, first.me.id, second.id, { key: 'OPS', name: 'Ops', description: '' })
    await first.task('Due today', { dueDate: '2026-11-29' })
    await createTask(db, first.me.id, second.id, { ...base, projectId: ops.id, title: 'Late', assigneeId: first.me.id, dueDate: '2026-11-02' })
    const stranger = await createTestUser(db)
    const foreign = await createTestWorkspace(db, stranger.id)
    const other = await createProject(db, stranger.id, foreign.id, { key: 'FOR', name: 'Foreign', description: '' })
    await createTask(db, stranger.id, foreign.id, { ...base, projectId: other.id, title: 'Foreign', assigneeId: stranger.id, dueDate: '2026-11-02' })

    const next = await getMyWhatsNext(db, first.me.id, utc, now)
    expect(next.tasks.map(t => [t.ref, t.workspaceId])).toEqual([['OPS-1', second.id], ['BAL-1', first.workspace.id]])
  })

  it('reads today in the time zone of the user', async () => {
    const { me, workspace, task } = await setup()
    await task('Due on the 30th', { dueDate: '2026-11-30' })
    const evening = new Date('2026-11-29T23:30:00Z')

    expect((await getWhatsNext(db, me.id, workspace.id, utc, evening)).tasks).toEqual([])
    expect((await getWhatsNext(db, me.id, workspace.id, { timeZone: 'Europe/Paris' }, evening)).tasks).toEqual([expect.objectContaining({ title: 'Due on the 30th', reason: 'today' })])
    expect(whatsNextQuerySchema.safeParse({ timeZone: 'Mars/Olympus' }).success).toBe(false)
    expect(whatsNextQuerySchema.parse({})).toEqual(utc)
  })

  it('judges a branch by its latest pipeline, however many older ones it has', async () => {
    const { me, workspace, project } = await setup()
    await db.update(users).set({ gitlabUserId: randomInt(1, 2 ** 31 - 1), gitlabUsername: 'me' }).where(eq(users.id, me.id))
    const [link] = await db.insert(gitlabLinks).values({ workspaceId: workspace.id, projectId: project.id, gitlabProjectId: randomInt(1, 2 ** 31 - 1), path: 'group/balise', webUrl: 'https://gitlab.test/group/balise' }).returning()
    const pipeline = (externalId: number, ref: string, state: string, updatedAt: Date) => ({
      workspaceId: workspace.id, linkId: link!.id, kind: 'pipeline' as const, externalId: String(externalId), title: `pipeline ${externalId}`, state, url: `https://gitlab.test/pipeline/${externalId}`, ref, author: 'me', updatedAt
    })
    await db.insert(gitlabItems).values([
      ...Array.from({ length: 500 }, (_, i) => pipeline(i, 'busy', 'success', new Date(Date.UTC(2026, 10, 25, 0, i)))),
      pipeline(1000, 'busy', 'failed', new Date('2026-11-28T10:00:00Z')),
      pipeline(1001, 'fixed', 'failed', new Date('2026-11-28T09:00:00Z')),
      pipeline(1002, 'fixed', 'success', new Date('2026-11-28T10:00:00Z'))
    ])

    const next = await getWhatsNext(db, me.id, workspace.id, utc, now)
    expect(next.pipelines.map(p => [p.branch, p.url])).toEqual([['busy', 'https://gitlab.test/pipeline/1000']])
  })
})
