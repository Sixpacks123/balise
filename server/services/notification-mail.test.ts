import { describe, expect, it } from 'vitest'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { taskInput } from '../../test/gitlab'
import { addComment } from './comments'
import { listNotifications, markNotificationsRead } from './notifications'
import { collectNotificationEmails, getNotificationSettings, saveNotificationSettings, unsubscribe, unsubscribeToken, type MailConfig } from './notification-mail'
import { createProject } from './projects'
import { createTask } from './tasks'

const db = useTestDb()
const config: MailConfig = { appUrl: 'https://balise.test', unsubscribeKey: 'k'.repeat(32), instanceName: 'Balise' }
const hoursLater = (hours: number) => new Date(Date.now() + hours * 3600_000)

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'BAL', name: 'Balise', description: '' })
  const member = await addTestMember(db, workspace.id, 'member')
  return { owner, workspace, project, member }
}

const mailsTo = async (email: string, now?: Date) => (await collectNotificationEmails(db, config, now)).filter(mail => mail.to === email)

describe('notification emails', () => {
  it('emails the kinds set to email right away, once, in the chosen language', async () => {
    const { owner, workspace, project, member } = await setup()
    await saveNotificationSettings(db, member.id, { digest: 'off', locale: 'fr', channels: { assigned: 'email' } })
    const task = await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: project.id, title: 'Livrer', assigneeId: member.id })
    await addComment(db, owner.id, workspace.id, task.id, 'Pour info')

    const [mail, ...others] = await mailsTo(member.email)
    expect(others).toEqual([])
    expect(mail!.subject).toBe('Balise: 1 nouvelle(s) notification(s)')
    expect(mail!.text).toContain(`${owner.name} vous a assigné: BAL-1 Livrer`)
    expect(mail!.text).toContain('https://balise.test/projects/BAL/tasks/1')
    expect(mail!.text).toContain(`token=${unsubscribeToken(config.unsubscribeKey, member.id)}`)
    expect(mail!.text).not.toContain('commenté')
    expect(await mailsTo(member.email)).toEqual([])
  })

  it('sends a digest of the unread notifications not emailed yet, at most once a period', async () => {
    const { owner, workspace, project, member } = await setup()
    await saveNotificationSettings(db, member.id, { digest: 'daily', locale: 'en', channels: {} })
    await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: project.id, title: 'One', assigneeId: member.id })
    await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: project.id, title: 'Two', assigneeId: member.id })
    await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: project.id, title: 'Read', assigneeId: member.id })
    const read = (await listNotifications(db, member.id, workspace.id)).find(n => n.title === 'Read')
    await markNotificationsRead(db, member.id, workspace.id, [read!.id])

    const [digest] = await mailsTo(member.email)
    expect(digest!.subject).toBe('Balise: Your digest: 2 unread notification(s)')
    expect(await mailsTo(member.email, hoursLater(1))).toEqual([])

    await createTask(db, owner.id, workspace.id, { ...taskInput, projectId: project.id, title: 'Three', assigneeId: member.id })
    expect(await mailsTo(member.email, hoursLater(25))).toMatchObject([{ subject: 'Balise: Your digest: 1 unread notification(s)' }])
  })

  it('unsubscribes from every email with the signed link only', async () => {
    const { member } = await setup()
    await saveNotificationSettings(db, member.id, { digest: 'weekly', locale: 'en', channels: { mentioned: 'email', commented: 'none' } })
    await expect(unsubscribe(db, config.unsubscribeKey, member.id, 'x'.repeat(43))).rejects.toMatchObject({ status: 403 })
    await unsubscribe(db, config.unsubscribeKey, member.id, unsubscribeToken(config.unsubscribeKey, member.id))
    expect(await getNotificationSettings(db, member.id)).toEqual({ digest: 'off', locale: 'en', channels: { mentioned: 'app', commented: 'none' } })
  })
})
