import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { gitlabWebhookSchema } from '#shared/schemas/gitlab'
import { addTestMember, createTestUser, useTestDb } from '../../test/db'
import { gitlabLinks } from '../db/schema'
import { client, setupGitlab } from '../../test/gitlab'
import { handleWebhook, syncLink } from './gitlab'
import { isTagName, publishGitlabRelease } from './gitlab-releases'
import { createRelease, listReleases, updateRelease } from './planning'

const db = useTestDb()

describe('gitlab releases', () => {
  it('publishes a release in GitLab once, for an admin, and follows releases published in GitLab', async () => {
    const { owner, workspace, project, id, gitlab } = await setupGitlab(db)
    const member = await addTestMember(db, workspace.id, 'member')
    const planned = await createRelease(db, owner.id, workspace.id, { projectId: project.id, name: 'v1.2.0', description: 'Roadmap export', targetDate: null })
    expect((await listReleases(db, owner.id, workspace.id, project.id))[0]).toMatchObject({ gitlabUrl: null, gitlabPublishable: true })

    await expect(publishGitlabRelease(db, client, member.id, workspace.id, planned.id)).rejects.toMatchObject({ status: 403 })
    await publishGitlabRelease(db, client, owner.id, workspace.id, planned.id)
    expect(gitlab.tags.get('v1.2.0')).toBe('main')
    expect(gitlab.releases[0]).toMatchObject({ tag_name: 'v1.2.0', description: 'Roadmap export' })
    const [published] = await listReleases(db, owner.id, workspace.id, project.id)
    expect(published).toMatchObject({ gitlabUrl: 'https://gitlab.test/group/balise/-/releases/v1.2.0', gitlabPublishable: false })
    expect(published!.releasedAt).not.toBeNull()
    await expect(publishGitlabRelease(db, client, owner.id, workspace.id, planned.id)).rejects.toMatchObject({ status: 409 })

    const next = await createRelease(db, owner.id, workspace.id, { projectId: project.id, name: 'v1.3.0', description: '', targetDate: null })
    await handleWebhook(db, client, gitlabWebhookSchema.parse({ object_kind: 'release', project: { id, web_url: 'https://gitlab.test/group/balise' }, action: 'create', tag: 'v1.3.0', name: 'v1.3.0', url: 'https://gitlab.test/group/balise/-/releases/v1.3.0', created_at: new Date().toISOString() }))
    expect((await listReleases(db, owner.id, workspace.id, project.id)).find(release => release.id === next.id)).toMatchObject({ gitlabUrl: 'https://gitlab.test/group/balise/-/releases/v1.3.0' })
    expect((await listReleases(db, owner.id, workspace.id, project.id)).find(release => release.id === next.id)!.releasedAt).not.toBeNull()
  })
  it('keeps a release reopened in Balise, refuses invalid tag names and other workspaces', async () => {
    const { owner, workspace, project, gitlab } = await setupGitlab(db)
    const stranger = await createTestUser(db)
    const release = await createRelease(db, owner.id, workspace.id, { projectId: project.id, name: 'v2.0.0', description: '', targetDate: null })
    await publishGitlabRelease(db, client, owner.id, workspace.id, release.id)
    await updateRelease(db, owner.id, workspace.id, release.id, { released: false })
    const [link] = await db.select().from(gitlabLinks).where(eq(gitlabLinks.projectId, project.id))
    await syncLink(db, client, link!)
    expect((await listReleases(db, owner.id, workspace.id, project.id))[0]!.releasedAt).toBeNull()
    expect(gitlab.releases).toHaveLength(1)

    const sprint = await createRelease(db, owner.id, workspace.id, { projectId: project.id, name: 'Sprint 3', description: '', targetDate: null })
    expect((await listReleases(db, owner.id, workspace.id, project.id)).find(r => r.id === sprint.id)).toMatchObject({ gitlabPublishable: false })
    await expect(publishGitlabRelease(db, client, owner.id, workspace.id, sprint.id)).rejects.toMatchObject({ status: 400 })
    await expect(publishGitlabRelease(db, client, stranger.id, workspace.id, release.id)).rejects.toMatchObject({ status: 404 })
    expect([isTagName('v1.2.0'), isTagName('release/2026-11'), isTagName('a..b'), isTagName('v1.')]).toEqual([true, true, false, false])
  })
})
