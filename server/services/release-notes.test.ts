import { describe, expect, it } from 'vitest'
import { createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { gitlabItems, gitlabLinks } from '../db/schema'
import { createLabel } from './labels'
import { createRelease, updateRelease } from './planning'
import { createProject, updateProject } from './projects'
import { generateReleaseNotes } from './release-notes'
import { createTask } from './tasks'

const db = useTestDb()

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'REL', name: 'Release', description: '' })
  const feature = await createLabel(db, owner.id, workspace.id, { name: 'feature', color: 'primary' })
  const bug = await createLabel(db, owner.id, workspace.id, { name: 'bug', color: 'error' })
  const release = await createRelease(db, owner.id, workspace.id, { projectId: project.id, name: 'v1.0', description: '', targetDate: null })
  const add = (title: string, labelIds: string[], status: 'done' | 'todo' = 'done') => createTask(db, owner.id, workspace.id, {
    projectId: project.id, parentId: null, title, description: '', status, priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds, milestoneId: null, cycleId: null, releaseIds: [release.id]
  })
  return { owner, workspace, project, feature, bug, release, add }
}

describe('release notes', () => {
  it('groups finished tasks by the sections of the project, with references and merge requests', async () => {
    const { owner, workspace, project, feature, bug, release, add } = await setup()
    const login = await add('SSO login', [feature.id])
    await add('Crash on save', [bug.id])
    await add('Bump dependencies', [])
    await add('Not finished', [feature.id], 'todo')
    await updateProject(db, owner.id, workspace.id, project.id, { releaseNoteSections: [{ labelId: feature.id, title: 'Nouveautés' }, { labelId: bug.id, title: 'Corrections' }] })
    const [link] = await db.insert(gitlabLinks).values({ workspaceId: workspace.id, projectId: project.id, gitlabProjectId: 1, path: 'g/p', webUrl: 'https://gitlab.example.com/g/p' }).returning()
    await db.insert(gitlabItems).values({ workspaceId: workspace.id, linkId: link!.id, kind: 'merge_request', externalId: '34', title: 'SSO', state: 'merged', url: 'https://gitlab.example.com/g/p/-/merge_requests/34', taskId: login.id, updatedAt: new Date() })

    const { markdown } = await generateReleaseNotes(db, owner.id, workspace.id, release.id, { locale: 'fr', refs: true })
    expect(markdown).toBe([
      '## Nouveautés', '', '- SSO login (REL-1, [!34](https://gitlab.example.com/g/p/-/merge_requests/34))', '',
      '## Corrections', '', '- Crash on save (REL-2)', '',
      '## Autres changements', '', '- Bump dependencies (REL-3)', ''
    ].join('\n'))

    const customer = await generateReleaseNotes(db, owner.id, workspace.id, release.id, { locale: 'en', refs: false })
    expect(customer.markdown).toContain('## Other changes\n\n- Bump dependencies\n')
    expect(customer.markdown).not.toContain('REL-')
  })

  it('makes one section per label when the project sets none, and saves the edited notes', async () => {
    const { owner, workspace, release, feature, add } = await setup()
    await add('Dark mode', [feature.id])

    const { markdown } = await generateReleaseNotes(db, owner.id, workspace.id, release.id, { locale: 'en', refs: true })
    expect(markdown).toBe('## feature\n\n- Dark mode (REL-1)\n')

    const saved = await updateRelease(db, owner.id, workspace.id, release.id, { notes: '## New\n\n- Dark mode' })
    expect(saved.notes).toBe('## New\n\n- Dark mode')
  })

  it('refuses labels of another workspace and releases out of reach', async () => {
    const { owner, workspace, project, release } = await setup()
    const other = await createTestUser(db)
    const otherWorkspace = await createTestWorkspace(db, other.id)
    const foreign = await createLabel(db, other.id, otherWorkspace.id, { name: 'x', color: 'neutral' })

    await expect(updateProject(db, owner.id, workspace.id, project.id, { releaseNoteSections: [{ labelId: foreign.id, title: 'X' }] })).rejects.toMatchObject({ status: 400 })
    await expect(generateReleaseNotes(db, other.id, otherWorkspace.id, release.id, { locale: 'en', refs: true })).rejects.toMatchObject({ status: 404 })
  })
})
