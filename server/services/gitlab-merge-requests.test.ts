import { describe, expect, it } from 'vitest'
import { gitlabWebhookSchema } from '#shared/schemas/gitlab'
import { addTestMember, createTestUser, useTestDb } from '../../test/db'
import { client, setupGitlab } from '../../test/gitlab'
import { handleWebhook } from './gitlab'
import { createTaskIssue } from './gitlab-issues'
import { branchName, createTaskMergeRequest, setFollowMergeRequests } from './gitlab-merge-requests'
import { getTask, updateTask } from './tasks'

const db = useTestDb()

describe('gitlab merge requests', () => {
  it('opens a branch and a draft merge request that closes the linked issue', async () => {
    const { owner, workspace, task, gitlab } = await setupGitlab(db)
    await createTaskIssue(db, client, owner.id, workspace.id, task.id)

    const mergeRequest = await createTaskMergeRequest(db, client, owner.id, workspace.id, task.id)

    expect(mergeRequest).toMatchObject({ iid: 1, branch: 'bal-1-export-roadmap' })
    expect(gitlab.branches.get('bal-1-export-roadmap')).toBe('main')
    expect(gitlab.mergeRequests[0]).toMatchObject({ title: 'Draft: BAL-1 Export roadmap', description: 'Closes #1', target_branch: 'main' })
    await expect(createTaskMergeRequest(db, client, owner.id, workspace.id, task.id)).rejects.toMatchObject({ status: 409, message: 'This task already has an open merge request' })
    expect(branchName('BAL-2', 'Évite les « doublons » !')).toBe('bal-2-evite-les-doublons')
  })

  it('moves the task forward with its merge request, only when asked', async () => {
    const { owner, workspace, project, task, id } = await setupGitlab(db)
    const hook = (state: string, draft: boolean, iid = 3) => gitlabWebhookSchema.parse({
      object_kind: 'merge_request',
      project: { id, web_url: 'https://gitlab.test/group/balise' },
      object_attributes: { iid, title: `${draft ? 'Draft: ' : ''}BAL-1 Export`, description: null, state, url: `https://gitlab.test/group/balise/-/merge_requests/${iid}`, source_branch: 'bal-1-export', draft, updated_at: new Date().toISOString() }
    })
    const status = async () => (await getTask(db, owner.id, workspace.id, task.id)).status

    await handleWebhook(db, client, hook('opened', true, 2))
    expect(await status()).toBe('todo')

    await setFollowMergeRequests(db, owner.id, workspace.id, project.id, true)
    await handleWebhook(db, client, hook('opened', true))
    expect(await status()).toBe('in_progress')
    await handleWebhook(db, client, hook('opened', false))
    expect(await status()).toBe('in_review')
    await handleWebhook(db, client, hook('opened', true))
    expect(await status()).toBe('in_review')
    await handleWebhook(db, client, hook('merged', false))
    expect(await status()).toBe('done')

    await updateTask(db, owner.id, workspace.id, task.id, { status: 'canceled' })
    await handleWebhook(db, client, hook('opened', false))
    expect(await status()).toBe('canceled')
  })

  it('reuses a branch left by an earlier attempt, and checks roles and workspaces', async () => {
    const { workspace, project, task, gitlab } = await setupGitlab(db)
    const viewer = await addTestMember(db, workspace.id, 'viewer')
    const member = await addTestMember(db, workspace.id, 'member')
    const stranger = await createTestUser(db)
    gitlab.branches.set('bal-1-export-roadmap', 'main')

    await expect(createTaskMergeRequest(db, client, viewer.id, workspace.id, task.id)).rejects.toMatchObject({ status: 403 })
    await expect(createTaskMergeRequest(db, client, stranger.id, workspace.id, task.id)).rejects.toMatchObject({ status: 404 })
    await expect(setFollowMergeRequests(db, member.id, workspace.id, project.id, true)).rejects.toMatchObject({ status: 403 })
    expect(await createTaskMergeRequest(db, client, member.id, workspace.id, task.id)).toMatchObject({ branch: 'bal-1-export-roadmap' })
    expect(gitlab.mergeRequests[0]).toMatchObject({ description: 'BAL-1' })
  })

  it('does not move a task reopened by hand when the merged request changes again', async () => {
    const { owner, workspace, project, task, id } = await setupGitlab(db)
    await setFollowMergeRequests(db, owner.id, workspace.id, project.id, true)
    const hook = (title: string) => gitlabWebhookSchema.parse({
      object_kind: 'merge_request',
      project: { id, web_url: 'https://gitlab.test/group/balise' },
      object_attributes: { iid: 4, title, description: null, state: 'merged', url: 'https://gitlab.test/group/balise/-/merge_requests/4', source_branch: 'bal-1-export', draft: false, updated_at: new Date().toISOString() }
    })
    await handleWebhook(db, client, hook('BAL-1 Export'))
    await updateTask(db, owner.id, workspace.id, task.id, { status: 'todo' })
    await handleWebhook(db, client, hook('BAL-1 Export'))
    expect((await getTask(db, owner.id, workspace.id, task.id)).status).toBe('todo')
  })
})
