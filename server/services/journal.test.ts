import { randomInt } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { gitlabWebhookSchema, type GitlabWebhook } from '#shared/schemas/gitlab'
import { journalQuerySchema } from '#shared/schemas/journal'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { client, setupGitlab, taskInput } from '../../test/gitlab'
import { activityLog, users } from '../db/schema'
import { addComment } from './comments'
import { handleWebhook } from './gitlab'
import { getJournal, getTeamJournal, saveJournalNote } from './journal'
import { setGuestProjects } from './members'
import { createProject } from './projects'
import { createTask, updateTask } from './tasks'

const db = useTestDb()

const day = (date: string, timeZone = 'UTC') => ({ from: date, to: date, timeZone })

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'BAL', name: 'Balise', description: '' })
  return { owner, workspace, project }
}

/** Moves the whole activity of a workspace to one instant. */
async function activityAt(workspaceId: string, at: string) {
  await db.update(activityLog).set({ createdAt: new Date(at) }).where(eq(activityLog.workspaceId, workspaceId))
}

describe('journal', () => {
  it('groups the tasks a member created, started, finished and commented, by project and by day of their time zone', async () => {
    const { owner, workspace, project } = await setup()
    const other = await createProject(db, owner.id, workspace.id, { key: 'OPS', name: 'Ops', description: '' })
    const task = await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: project.id, title: 'Export' })
    await updateTask(db, owner.id, workspace.id, task.id, { status: 'in_progress' })
    await updateTask(db, owner.id, workspace.id, task.id, { title: 'Export roadmap' })
    await updateTask(db, owner.id, workspace.id, task.id, { status: 'done' })
    await addComment(db, owner.id, workspace.id, task.id, 'Shipped')
    await addComment(db, owner.id, workspace.id, task.id, 'Really')
    await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: other.id, title: 'Backups' })
    const colleague = await addTestMember(db, workspace.id, 'member')
    await createTask(db, colleague.id, workspace.id, { ...taskInput, projectId: project.id, title: 'Not mine' })
    await activityAt(workspace.id, '2026-11-27T23:30:00Z')

    const paris = await getJournal(db, owner.id, workspace.id, day('2026-11-28', 'Europe/Paris'))
    expect(paris.days).toEqual([{
      date: '2026-11-28',
      note: '',
      projects: [
        { id: project.id, key: 'BAL', name: 'Balise', tasks: [{ ref: 'BAL-1', title: 'Export roadmap', actions: ['created', 'started', 'done', 'commented'] }], mergeRequests: [], commits: [] },
        { id: other.id, key: 'OPS', name: 'Ops', tasks: [{ ref: 'OPS-1', title: 'Backups', actions: ['created'] }], mergeRequests: [], commits: [] }
      ]
    }])
    expect((await getJournal(db, owner.id, workspace.id, day('2026-11-28'))).days[0]!.projects).toEqual([])

    const week = await getJournal(db, owner.id, workspace.id, { from: '2026-11-23', to: '2026-11-29', timeZone: 'UTC' })
    expect(week.days.map(d => [d.date, d.projects.length])).toEqual([['2026-11-23', 0], ['2026-11-24', 0], ['2026-11-25', 0], ['2026-11-26', 0], ['2026-11-27', 2], ['2026-11-28', 0], ['2026-11-29', 0]])
  })

  it('keeps the note of the day to its author, and removes it when emptied', async () => {
    const { owner, workspace } = await setup()
    const colleague = await addTestMember(db, workspace.id, 'member')

    expect(await saveJournalNote(db, owner.id, workspace.id, '2026-11-28', 'Call with the client')).toEqual({ day: '2026-11-28', body: 'Call with the client' })
    await saveJournalNote(db, owner.id, workspace.id, '2026-11-28', 'Call with the client, **2h**')
    expect((await getJournal(db, owner.id, workspace.id, day('2026-11-28'))).days[0]!.note).toBe('Call with the client, **2h**')
    expect((await getJournal(db, colleague.id, workspace.id, day('2026-11-28'))).days[0]!.note).toBe('')
    expect(await db.select().from(activityLog).where(eq(activityLog.entityType, 'journal_note'))).toEqual([])

    await saveJournalNote(db, owner.id, workspace.id, '2026-11-28', '  ')
    expect((await getJournal(db, owner.id, workspace.id, day('2026-11-28'))).days[0]!.note).toBe('')

    const stranger = await createTestUser(db)
    await expect(saveJournalNote(db, stranger.id, workspace.id, '2026-11-28', 'x')).rejects.toMatchObject({ status: 404 })
  })

  it('adds the merge requests and commits of the member from GitLab', async () => {
    const { owner, workspace, task, id } = await setupGitlab(db, 'read')
    const gitlabUserId = randomInt(1, 2 ** 31 - 1)
    await db.update(users).set({ gitlabUserId }).where(eq(users.id, owner.id))
    const hook = (payload: Record<string, unknown>) => handleWebhook(db, client, gitlabWebhookSchema.parse({ project: { id: payload.projectId, web_url: 'https://gitlab.test/group/balise' }, ...payload }) as GitlabWebhook)
    const mergeRequest = (iid: number, fields: Record<string, unknown>) => hook({
      object_kind: 'merge_request',
      projectId: id,
      object_attributes: { iid, title: `MR ${iid}`, state: 'opened', url: `https://gitlab.test/mr/${iid}`, source_branch: `b${iid}`, created_at: '2026-11-28T09:00:00Z', updated_at: '2026-11-28T10:00:00Z', ...fields },
      reviewers: fields.reviewers ?? []
    })
    await mergeRequest(1, { author_id: gitlabUserId, title: `MR 1 ${task.ref}` })
    await mergeRequest(2, { author_id: gitlabUserId, state: 'merged', created_at: '2026-11-20T09:00:00Z' })
    await mergeRequest(3, { author_id: gitlabUserId + 1, reviewers: [{ id: gitlabUserId, username: 'me' }] })
    await mergeRequest(4, { author_id: gitlabUserId + 1 })
    await hook({
      object_kind: 'push',
      projectId: id,
      user_id: gitlabUserId,
      ref: 'refs/heads/b1',
      commits: [
        { id: 'a'.repeat(40), title: 'Pushed by me', message: 'Pushed by me', timestamp: '2026-11-28T11:00:00Z', url: 'https://gitlab.test/c/a', author: { name: 'Someone', email: 'someone@test.local' } },
        { id: 'b'.repeat(40), title: 'Written by me', message: 'Written by me', timestamp: '2026-11-27T11:00:00Z', url: 'https://gitlab.test/c/b', author: { name: 'Me', email: owner.email.toUpperCase() } }
      ]
    })
    await hook({ object_kind: 'push', projectId: id, user_id: gitlabUserId + 1, ref: 'refs/heads/main', commits: [{ id: 'c'.repeat(40), title: 'Not mine', message: '', timestamp: '2026-11-28T11:00:00Z', url: 'https://gitlab.test/c/c', author: { name: 'X', email: 'x@test.local' } }] })

    const journal = await getJournal(db, owner.id, workspace.id, { from: '2026-11-27', to: '2026-11-28', timeZone: 'UTC' })
    expect(journal.gitlabLinked).toBe(true)
    const [before, today] = journal.days.map(d => d.projects[0])
    expect(before).toMatchObject({ mergeRequests: [], commits: [{ sha: 'bbbbbbbb', title: 'Written by me', branch: 'b1' }] })
    expect(today!.mergeRequests).toEqual([
      { iid: '1', title: `MR 1 ${task.ref}`, url: 'https://gitlab.test/mr/1', actions: ['opened'] },
      { iid: '2', title: 'MR 2', url: 'https://gitlab.test/mr/2', actions: ['merged'] },
      { iid: '3', title: 'MR 3', url: 'https://gitlab.test/mr/3', actions: ['reviewed'] }
    ])
    expect(today!.commits).toEqual([{ sha: 'aaaaaaaa', title: 'Pushed by me', url: 'https://gitlab.test/c/a', branch: 'b1' }])
  })

  it('keeps the author and branch of a commit pushed again by another member through a merge', async () => {
    const { owner, workspace, id } = await setupGitlab(db, 'read')
    const colleague = await addTestMember(db, workspace.id, 'member')
    const [ownerGitlab, colleagueGitlab] = [randomInt(1, 2 ** 30), randomInt(2 ** 30, 2 ** 31 - 1)]
    await db.update(users).set({ gitlabUserId: ownerGitlab }).where(eq(users.id, owner.id))
    await db.update(users).set({ gitlabUserId: colleagueGitlab }).where(eq(users.id, colleague.id))
    const push = (userId: number, branch: string, commits: { id: string, title: string, email: string }[]) => handleWebhook(db, client, gitlabWebhookSchema.parse({
      object_kind: 'push',
      project: { id, web_url: 'https://gitlab.test/group/balise' },
      user_id: userId,
      ref: `refs/heads/${branch}`,
      commits: commits.map(c => ({ id: c.id, title: c.title, message: c.title, timestamp: '2026-11-28T11:00:00Z', url: `https://gitlab.test/c/${c.id}`, author: { name: c.title, email: c.email } }))
    }) as GitlabWebhook)
    const mine = { id: 'd'.repeat(40), title: 'Mine', email: owner.email }
    const theirs = { id: 'e'.repeat(40), title: 'Theirs', email: colleague.email }
    await push(ownerGitlab, 'b1', [mine, theirs])
    await push(colleagueGitlab, 'main', [mine, theirs])

    const commitsOf = async (userId: string) => (await getJournal(db, userId, workspace.id, day('2026-11-28'))).days[0]!.projects.flatMap(p => p.commits)
    expect(await commitsOf(owner.id)).toEqual([{ sha: 'dddddddd', title: 'Mine', url: `https://gitlab.test/c/${mine.id}`, branch: 'b1' }])
    expect(await commitsOf(colleague.id)).toEqual([{ sha: 'eeeeeeee', title: 'Theirs', url: `https://gitlab.test/c/${theirs.id}`, branch: 'b1' }])
  })

  it('reads only the projects the member can see', async () => {
    const { owner, workspace, project } = await setup()
    const hidden = await createProject(db, owner.id, workspace.id, { key: 'HID', name: 'Hidden', description: '' })
    const guest = await addTestMember(db, workspace.id, 'guest')
    await setGuestProjects(db, owner.id, workspace.id, guest.id, [project.id])
    const shared = await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: project.id, title: 'Shared' })
    const secret = await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: hidden.id, title: 'Secret' })
    await addComment(db, guest.id, workspace.id, shared.id, 'Seen')
    await setGuestProjects(db, owner.id, workspace.id, guest.id, [hidden.id])
    await addComment(db, guest.id, workspace.id, secret.id, 'Seen too')
    await setGuestProjects(db, owner.id, workspace.id, guest.id, [project.id])

    const today = new Date().toISOString().slice(0, 10)
    expect((await getJournal(db, guest.id, workspace.id, day(today))).days[0]!.projects.map(p => p.key)).toEqual(['BAL'])

    const otherWorkspace = await createTestWorkspace(db, owner.id)
    expect((await getJournal(db, owner.id, otherWorkspace.id, day(today))).days[0]!.projects).toEqual([])
  })

  it('lists the open tasks of the member waiting on unfinished ones', async () => {
    const { owner, workspace, project } = await setup()
    const blocker = await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: project.id, title: 'API' })
    const finished = await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: project.id, title: 'Schema', status: 'done' })
    const front = await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: project.id, title: 'Front', assigneeId: owner.id })
    const docs = await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: project.id, title: 'Docs', assigneeId: owner.id })
    const unassigned = await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: project.id, title: 'Ops' })
    await updateTask(db, owner.id, workspace.id, front.id, { blockedByIds: [blocker.id, finished.id] })
    await updateTask(db, owner.id, workspace.id, docs.id, { blockedByIds: [finished.id] })
    await updateTask(db, owner.id, workspace.id, unassigned.id, { blockedByIds: [blocker.id] })

    expect((await getJournal(db, owner.id, workspace.id, day('2026-11-28'))).blocked).toEqual([{ ref: 'BAL-3', title: 'Front', blockedBy: ['BAL-1'] }])
  })

  it('gives the team journal of a project to its members, without the personal notes', async () => {
    const { owner, workspace, project } = await setup()
    const colleague = await addTestMember(db, workspace.id, 'member')
    await db.update(users).set({ name: 'Zoé' }).where(eq(users.id, colleague.id))
    await db.update(users).set({ name: 'Aubin' }).where(eq(users.id, owner.id))
    const other = await createProject(db, owner.id, workspace.id, { key: 'OPS', name: 'Ops', description: '' })
    await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: project.id, title: 'Mine' })
    await createTask(db, colleague.id, workspace.id, { ...taskInput, projectId: project.id, title: 'Theirs' })
    await createTask(db, colleague.id, workspace.id, { ...taskInput, projectId: other.id, title: 'Elsewhere' })
    await saveJournalNote(db, owner.id, workspace.id, '2026-11-28', 'Private')
    await activityAt(workspace.id, '2026-11-28T10:00:00Z')

    expect(await getTeamJournal(db, colleague.id, workspace.id, project.id, { date: '2026-11-28', timeZone: 'UTC' })).toEqual({
      date: '2026-11-28',
      timeZone: 'UTC',
      members: [
        { userId: owner.id, name: 'Aubin', email: owner.email, tasks: [{ ref: 'BAL-1', title: 'Mine', actions: ['created'] }], mergeRequests: [], commits: [] },
        { userId: colleague.id, name: 'Zoé', email: colleague.email, tasks: [{ ref: 'BAL-2', title: 'Theirs', actions: ['created'] }], mergeRequests: [], commits: [] }
      ]
    })

    const guest = await addTestMember(db, workspace.id, 'guest')
    await setGuestProjects(db, owner.id, workspace.id, guest.id, [project.id])
    await expect(getTeamJournal(db, guest.id, workspace.id, project.id, { date: '2026-11-28', timeZone: 'UTC' })).rejects.toMatchObject({ status: 403 })
    const elsewhere = await setup()
    await expect(getTeamJournal(db, owner.id, workspace.id, elsewhere.project.id, { date: '2026-11-28', timeZone: 'UTC' })).rejects.toMatchObject({ status: 404 })
  })

  it('validates the period and the time zone', () => {
    expect(journalQuerySchema.safeParse({ from: '2026-11-28', to: '2026-11-27' }).success).toBe(false)
    expect(journalQuerySchema.safeParse({ from: '2026-01-01', to: '2026-03-31' }).success).toBe(false)
    expect(journalQuerySchema.safeParse({ from: '2026-11-28', to: '2026-11-28', timeZone: 'Mars/Olympus' }).success).toBe(false)
    expect(journalQuerySchema.parse({ from: '2026-11-28', to: '2026-11-28' })).toMatchObject({ timeZone: 'UTC' })
  })
})
