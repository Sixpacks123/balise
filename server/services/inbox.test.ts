import { describe, expect, it } from 'vitest'
import { parseMentions } from '#shared/schemas/notifications'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { taskInput } from '../../test/gitlab'
import { notificationSettings } from '../db/schema'
import { addComment, updateComment } from './comments'
import { getTaskFollow, listNotifications, markNotificationsRead, setTaskFollow } from './notifications'
import { createProject } from './projects'
import { createTask, updateTask } from './tasks'

const db = useTestDb()

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'BAL', name: 'Balise', description: '' })
  const member = await addTestMember(db, workspace.id, 'member')
  return { owner, workspace, project, member }
}

const kinds = async (userId: string, workspaceId: string) => (await listNotifications(db, userId, workspaceId)).map(n => n.kind)

describe('inbox', () => {
  it('reads mentions as @email, lowercased, once each', () => {
    expect(parseMentions('Hi @Paul@Example.com, and @paul@example.com. Mail me at me@x.io or @ana@x.io.')).toEqual(['paul@example.com', 'ana@x.io'])
    expect(parseMentions('no mention @ here, nor @paul')).toEqual([])
    expect(parseMentions('cc @first\\_last@x.io and @[alice@example.com](mailto:alice@example.com)')).toEqual(['first_last@x.io', 'alice@example.com'])
  })

  it('notifies the assignee and the mentioned members, who then follow the task', async () => {
    const { owner, workspace, project, member } = await setup()
    const other = await addTestMember(db, workspace.id, 'member')
    const task = await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: project.id, title: 'Ship', assigneeId: member.id, description: `Ask @${other.email}` })

    expect(await kinds(member.id, workspace.id)).toEqual(['assigned'])
    expect(await listNotifications(db, other.id, workspace.id)).toMatchObject([{ kind: 'mentioned', ref: 'BAL-1', actorName: owner.name }])
    expect(await kinds(owner.id, workspace.id)).toEqual([])
    expect(await getTaskFollow(db, other.id, workspace.id, task.id)).toEqual({ following: true })
  })

  it('tells followers of comments and status changes, never the actor nor twice', async () => {
    const { owner, workspace, project, member } = await setup()
    const mentioned = await addTestMember(db, workspace.id, 'member')
    const task = await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: project.id, title: 'Review', assigneeId: member.id })

    await addComment(db, member.id, workspace.id, task.id, `Done, @${mentioned.email} can check`)
    expect(await kinds(owner.id, workspace.id)).toEqual(['commented'])
    expect(await kinds(mentioned.id, workspace.id)).toEqual(['mentioned'])
    expect(await kinds(member.id, workspace.id)).toEqual(['assigned'])

    await updateTask(db, owner.id, workspace.id, task.id, { status: 'done' })
    expect(await kinds(member.id, workspace.id)).toEqual(['status_changed', 'assigned'])
    expect(await kinds(mentioned.id, workspace.id)).toEqual(['status_changed', 'mentioned'])
    expect(await kinds(owner.id, workspace.id)).toEqual(['commented'])
  })

  it('notifies only the members newly mentioned by an edit', async () => {
    const { owner, workspace, project, member } = await setup()
    const later = await addTestMember(db, workspace.id, 'member')
    const task = await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: project.id, title: 'Spec' })
    const comment = await addComment(db, owner.id, workspace.id, task.id, `@${member.email} first`)
    await updateComment(db, owner.id, workspace.id, task.id, comment.id, `@${member.email} first, @${later.email} too`)
    expect(await kinds(member.id, workspace.id)).toEqual(['mentioned'])
    expect(await kinds(later.id, workspace.id)).toEqual(['mentioned'])

    await updateTask(db, owner.id, workspace.id, task.id, { description: `cc @${later.email}` })
    expect(await kinds(later.id, workspace.id)).toEqual(['mentioned', 'mentioned'])
    await updateTask(db, owner.id, workspace.id, task.id, { description: `cc @${later.email} again` })
    expect(await kinds(later.id, workspace.id)).toHaveLength(2)
  })

  it('ignores mentions of people who cannot see the project, and kinds turned off', async () => {
    const { owner, workspace, project, member } = await setup()
    const guest = await addTestMember(db, workspace.id, 'guest')
    const outsider = await createTestUser(db)
    await db.insert(notificationSettings).values({ userId: member.id, channels: { mentioned: 'none' } })
    const task = await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: project.id, title: 'Secret', description: `@${guest.email} @${outsider.email} @${member.email}` })

    expect(await kinds(member.id, workspace.id)).toEqual([])
    expect(await kinds(guest.id, workspace.id)).toEqual([])
    expect(await getTaskFollow(db, guest.id, workspace.id, task.id).catch(error => error.status)).toBe(404)
  })

  it('follows and unfollows a task, and filters the inbox', async () => {
    const { owner, workspace, project, member } = await setup()
    const task = await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: project.id, title: 'Watch me' })
    expect(await getTaskFollow(db, member.id, workspace.id, task.id)).toEqual({ following: false })
    await setTaskFollow(db, member.id, workspace.id, task.id, true)
    await addComment(db, owner.id, workspace.id, task.id, `@${member.email} look`)
    await addComment(db, owner.id, workspace.id, task.id, 'And this')
    expect(await kinds(member.id, workspace.id)).toEqual(['commented', 'mentioned'])
    expect((await listNotifications(db, member.id, workspace.id, 'mentions')).map(n => n.kind)).toEqual(['mentioned'])

    const [latest] = await listNotifications(db, member.id, workspace.id)
    await markNotificationsRead(db, member.id, workspace.id, [latest!.id])
    expect((await listNotifications(db, member.id, workspace.id, 'unread')).map(n => n.kind)).toEqual(['mentioned'])

    await setTaskFollow(db, member.id, workspace.id, task.id, false)
    await addComment(db, owner.id, workspace.id, task.id, 'Quiet now')
    expect(await kinds(member.id, workspace.id)).toHaveLength(2)
  })
})
