import { and, eq, inArray, isNull } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { Db } from '../db'
import { gitlabItems, gitlabLinks, releases } from '../db/schema'
import { requireProjectRole } from './access'
import { logActivity } from './activity'
import { releaseItem, upsertItems, type GitlabClient, type GitlabItemInput, type GitlabLink } from './gitlab'
import { twoWayLink } from './gitlab-issues'

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

// The Git rules for a tag name, roughly: no space, no control or special character, no "..", no leading or trailing "/" or ".".
const tagPattern = /^(?![./-])(?!.*\.\.)(?!.*[./]$)(?!.*\.lock$)[^\s~^:?*[\\]+$/

export function isTagName(name: string) {
  return tagPattern.test(name) && !name.includes('@{') && [...name].every(char => char.charCodeAt(0) > 0x1F && char.charCodeAt(0) !== 0x7F)
}

/**
 * A Balise release and a GitLab release are the same when the release name is the tag name.
 * Publishable: the project syncs two-way and GitLab has no release for that tag yet.
 */
export async function gitlabReleaseLinks(db: Db, workspaceId: string, rows: { projectId: string, name: string }[]) {
  const projectIds = [...new Set(rows.map(row => row.projectId))]
  if (!projectIds.length) {
    return () => ({ gitlabUrl: null, gitlabPublishable: false })
  }
  const links = await db
    .select({ id: gitlabLinks.id, projectId: gitlabLinks.projectId, mode: gitlabLinks.mode })
    .from(gitlabLinks)
    .where(and(eq(gitlabLinks.workspaceId, workspaceId), inArray(gitlabLinks.projectId, projectIds)))
  const published = links.length
    ? await db
        .select({ linkId: gitlabItems.linkId, tag: gitlabItems.externalId, url: gitlabItems.url })
        .from(gitlabItems)
        .where(and(eq(gitlabItems.workspaceId, workspaceId), inArray(gitlabItems.linkId, links.map(link => link.id)), eq(gitlabItems.kind, 'release'), eq(gitlabItems.state, 'released'), inArray(gitlabItems.externalId, rows.map(row => row.name))))
    : []
  return (row: { projectId: string, name: string }) => {
    const link = links.find(l => l.projectId === row.projectId)
    const url = (link && published.find(item => item.linkId === link.id && item.tag === row.name)?.url) ?? null
    return { gitlabUrl: url, gitlabPublishable: link?.mode === 'two_way' && !url && isTagName(row.name) }
  }
}

/** Creates the tag from the default branch, if missing, and the GitLab release, described by the release notes when saved; marks the Balise release released. Never deletes. */
export async function publishGitlabRelease(db: Db, client: GitlabClient, actorId: string, workspaceId: string, releaseId: string) {
  const [release] = await db
    .select({ projectId: releases.projectId, name: releases.name, description: releases.description, notes: releases.notes })
    .from(releases)
    .where(and(eq(releases.workspaceId, workspaceId), eq(releases.id, releaseId)))
  if (!release) {
    throw createError({ status: 404, message: 'Release not found' })
  }
  await requireProjectRole(db, workspaceId, release.projectId, actorId, 'admin')
  if (!isTagName(release.name)) {
    throw createError({ status: 400, message: 'The release name is not a valid Git tag name' })
  }
  const link = await twoWayLink(db, workspaceId, release.projectId)
  const project = await client.getProject(String(link.gitlabProjectId))
  if (!project.default_branch) {
    throw createError({ status: 400, message: 'The GitLab project has no default branch' })
  }
  const published = await client.createRelease(link.gitlabProjectId, { tag_name: release.name, name: release.name, description: release.notes || release.description, ref: project.default_branch })
  const item = releaseItem(published)
  await db.transaction(async (tx) => {
    await tx.update(releases).set({ releasedAt: item.updatedAt }).where(and(eq(releases.workspaceId, workspaceId), eq(releases.id, releaseId), isNull(releases.releasedAt)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'release', entityId: releaseId, action: 'gitlab_published', data: { name: release.name, url: item.url } })
  })
  await upsertItems(db, link, [item])
  return { name: release.name, url: item.url }
}

/** A release published in GitLab marks the Balise release with the same name as released, in a project synced two-way. */
export async function followGitlabRelease(tx: Tx, link: GitlabLink, item: GitlabItemInput) {
  if (link.mode !== 'two_way' || item.state !== 'released') {
    return
  }
  const marked = await tx
    .update(releases)
    .set({ releasedAt: item.updatedAt })
    .where(and(eq(releases.workspaceId, link.workspaceId), eq(releases.projectId, link.projectId), eq(releases.name, item.externalId), isNull(releases.releasedAt)))
    .returning({ id: releases.id, name: releases.name })
  for (const release of marked) {
    await logActivity(tx, { workspaceId: link.workspaceId, actorId: null, entityType: 'release', entityId: release.id, action: 'released', data: { name: release.name, source: 'gitlab' } })
  }
}
