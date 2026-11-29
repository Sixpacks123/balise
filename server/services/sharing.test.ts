import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { activityLog, projects, shareLinks } from '../db/schema'
import { listActivity } from './activity'
import { addComment } from './comments'
import { createMilestone, createRelease, updateRelease } from './planning'
import { createProject } from './projects'
import { createShareLink, getSharedView, listShareLinks, renewShareLink, revokeShareLink } from './sharing'
import { createTask } from './tasks'

const db = useTestDb()

/** Stands for the scrypt check of the route: the stored hash is the password with a prefix. */
const checkPassword = async (hash: string, password: string) => hash === `hashed:${password}`

function parse(url: string) {
  const [id, secret] = url.split('.')
  return { id: id!, secret: secret! }
}

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'PUB', name: 'Public', description: '' })
  const milestone = await createMilestone(db, owner.id, workspace.id, { projectId: project.id, name: 'Beta', description: 'Internal: client is late', targetDate: '2027-01-15' })
  const release = await createRelease(db, owner.id, workspace.id, { projectId: project.id, name: 'v1.0', description: 'Internal plan', targetDate: null })
  await updateRelease(db, owner.id, workspace.id, release.id, { notes: '## New\n\n- Dark mode' })
  const member = await addTestMember(db, workspace.id, 'member')
  const add = (title: string, status: 'done' | 'todo' | 'canceled') => createTask(db, owner.id, workspace.id, {
    projectId: project.id, parentId: null, title, description: 'Secret description', status, priority: 'high', assigneeId: member.id, dueDate: null, recurrence: null, labelIds: [], milestoneId: milestone.id, cycleId: null, releaseIds: [release.id]
  })
  const create = (input: Partial<Parameters<typeof createShareLink>[3]> = {}) =>
    createShareLink(db, owner.id, workspace.id, { projectId: project.id, releaseId: null, expiresInDays: 30, passwordHash: null, showNotes: true, ...input })
  return { owner, workspace, project, milestone, release, member, add, create }
}

describe('share links', () => {
  it('shows titles, statuses, progress and notes, and nothing else', async () => {
    const { owner, workspace, add, create } = await setup()
    const task = await add('Dark mode', 'done')
    await add('Export', 'todo')
    await add('Dropped', 'canceled')
    await addComment(db, owner.id, workspace.id, task.id, 'Private comment')
    const { token } = await create()

    const view = await getSharedView(db, parse(token), undefined, checkPassword)
    expect(view).toEqual({
      kind: 'roadmap',
      projectName: 'Public',
      milestones: [{ name: 'Beta', targetDate: '2027-01-15', closed: false, progress: { done: 1, total: 2 }, tasks: [{ title: 'Dark mode', status: 'done' }, { title: 'Export', status: 'todo' }] }],
      releases: [{ name: 'v1.0', targetDate: null, releasedAt: null, notes: '## New\n\n- Dark mode', progress: { done: 1, total: 2 }, tasks: [{ title: 'Dark mode', status: 'done' }, { title: 'Export', status: 'todo' }] }]
    })
    const text = JSON.stringify(view)
    for (const hidden of ['Secret description', 'Private comment', 'Internal', 'high', task.id, task.ref, owner.id]) {
      expect(text).not.toContain(hidden)
    }
  })

  it('shares one release, and leaves its notes out on request', async () => {
    const { owner, workspace, project, release, add, create } = await setup()
    await add('Dark mode', 'done')
    await createRelease(db, owner.id, workspace.id, { projectId: project.id, name: 'v2.0', description: '', targetDate: null })
    const { token } = await create({ releaseId: release.id, showNotes: false })

    const view = await getSharedView(db, parse(token), undefined, checkPassword)
    expect(view.kind).toBe('release')
    expect(view.milestones).toEqual([])
    expect(view.releases).toEqual([{ name: 'v1.0', targetDate: null, releasedAt: null, notes: null, progress: { done: 1, total: 1 }, tasks: [{ title: 'Dark mode', status: 'done' }] }])
  })

  it('asks for the password and refuses a wrong one', async () => {
    const { create } = await setup()
    const { token, link } = await create({ passwordHash: 'hashed:open sesame' })
    expect(link.hasPassword).toBe(true)
    expect(link).not.toHaveProperty('passwordHash')

    await expect(getSharedView(db, parse(token), undefined, checkPassword)).rejects.toMatchObject({ status: 401, message: 'Password required' })
    await expect(getSharedView(db, parse(token), 'guess', checkPassword)).rejects.toMatchObject({ status: 401, message: 'Wrong password' })
    expect((await getSharedView(db, parse(token), 'open sesame', checkPassword)).projectName).toBe('Public')
  })

  it('stops working once expired, and drops out of the list', async () => {
    const { owner, workspace, create } = await setup()
    const { token, link } = await create({ expiresInDays: 7 })
    await db.update(shareLinks).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(shareLinks.id, link.id))

    await expect(getSharedView(db, parse(token), undefined, checkPassword)).rejects.toMatchObject({ status: 410 })
    expect(await listShareLinks(db, owner.id, workspace.id)).toEqual([])
    await expect(renewShareLink(db, owner.id, workspace.id, link.id)).rejects.toMatchObject({ status: 404 })
  })

  it('hides the links of a private project from the activity of non-members', async () => {
    const { owner, workspace, project, member, create } = await setup()
    await db.update(projects).set({ isPrivate: true }).where(eq(projects.id, project.id))
    const { link } = await create()
    const kinds = async (userId: string) => (await listActivity(db, userId, workspace.id, { limit: 50 })).filter(entry => entry.entityId === link.id)
    expect(await kinds(owner.id)).toHaveLength(1)
    expect(await kinds(member.id)).toEqual([])
  })

  it('stops working at once when revoked or renewed, and logs both', async () => {
    const { owner, workspace, create } = await setup()
    const first = await create()
    const renewed = await renewShareLink(db, owner.id, workspace.id, first.link.id)
    await expect(getSharedView(db, parse(first.token), undefined, checkPassword)).rejects.toMatchObject({ status: 404 })
    expect((await getSharedView(db, parse(renewed.token), undefined, checkPassword)).kind).toBe('roadmap')

    await revokeShareLink(db, owner.id, workspace.id, first.link.id)
    await expect(getSharedView(db, parse(renewed.token), undefined, checkPassword)).rejects.toMatchObject({ status: 404 })

    const actions = await db.select({ action: activityLog.action, data: activityLog.data }).from(activityLog).where(eq(activityLog.entityId, first.link.id))
    expect(actions.map(entry => entry.action).sort()).toEqual(['created', 'renewed', 'revoked'])
    expect(actions[0]!.data).toEqual({ projectId: expect.any(String), project: 'PUB', release: null })
  })

  it('refuses a forged secret', async () => {
    const { create } = await setup()
    const { link } = await create()
    await expect(getSharedView(db, { id: link.id, secret: 'x'.repeat(43) }, undefined, checkPassword)).rejects.toMatchObject({ status: 404 })
  })

  it('is managed by admins only, inside their workspace', async () => {
    const { workspace, project, release, member, create } = await setup()
    const { link } = await create()
    await expect(listShareLinks(db, member.id, workspace.id)).rejects.toMatchObject({ status: 403 })
    await expect(createShareLink(db, member.id, workspace.id, { projectId: project.id, releaseId: null, expiresInDays: null, passwordHash: null, showNotes: true })).rejects.toMatchObject({ status: 403 })
    await expect(revokeShareLink(db, member.id, workspace.id, link.id)).rejects.toMatchObject({ status: 403 })

    const other = await setup()
    await expect(revokeShareLink(db, other.owner.id, other.workspace.id, link.id)).rejects.toMatchObject({ status: 404 })
    await expect(renewShareLink(db, other.owner.id, other.workspace.id, link.id)).rejects.toMatchObject({ status: 404 })
    await expect(other.create({ projectId: project.id })).rejects.toMatchObject({ status: 404 })
    await expect(other.create({ releaseId: release.id })).rejects.toMatchObject({ status: 404 })
    expect(await listShareLinks(db, other.owner.id, other.workspace.id)).toEqual([])
  })
})
