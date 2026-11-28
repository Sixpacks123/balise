import { and, asc, eq, inArray } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { ReleaseNotesOptions } from '#shared/schemas/planning'
import type { Db } from '../db'
import { gitlabItems, labels, projects, releases } from '../db/schema'
import { requireProjectRole } from './access'
import { listTasks } from './tasks'

const texts = {
  en: { other: 'Other changes', empty: 'No finished task in this release.' },
  fr: { other: 'Autres changements', empty: 'Aucune tâche terminée dans cette release.' }
}

/**
 * A Markdown draft from the finished tasks of a release, grouped by label: the sections set on the
 * project, in their order, or one section per label when none is set; the rest under "Other changes".
 */
export async function generateReleaseNotes(db: Db, actorId: string, workspaceId: string, releaseId: string, options: ReleaseNotesOptions) {
  const [release] = await db
    .select({ id: releases.id, name: releases.name, projectId: releases.projectId, sections: projects.releaseNoteSections })
    .from(releases)
    .innerJoin(projects, eq(projects.id, releases.projectId))
    .where(and(eq(releases.workspaceId, workspaceId), eq(releases.id, releaseId)))
  if (!release) {
    throw createError({ status: 404, message: 'Release not found' })
  }
  await requireProjectRole(db, workspaceId, release.projectId, actorId, 'viewer')
  const text = texts[options.locale]
  const done = await listTasks(db, actorId, workspaceId, { releaseId, status: ['done'], limit: 500 })
  if (!done.length) {
    return { name: release.name, markdown: `${text.empty}\n` }
  }

  const mergeRequests = options.refs
    ? await db
        .select({ taskId: gitlabItems.taskId, iid: gitlabItems.externalId, url: gitlabItems.url })
        .from(gitlabItems)
        .where(and(eq(gitlabItems.workspaceId, workspaceId), eq(gitlabItems.kind, 'merge_request'), inArray(gitlabItems.taskId, done.map(task => task.id))))
        .orderBy(asc(gitlabItems.externalId))
    : []
  const labelRows = await db.select({ id: labels.id, name: labels.name }).from(labels).where(eq(labels.workspaceId, workspaceId)).orderBy(asc(labels.name))
  const sections = release.sections.length ? release.sections : labelRows.map(label => ({ labelId: label.id, title: label.name }))

  const groups = new Map<string, string[]>()
  for (const task of done) {
    const section = sections.find(s => task.labelIds.includes(s.labelId))
    const title = section?.title ?? text.other
    const refs = options.refs
      ? [task.ref, ...mergeRequests.filter(mr => mr.taskId === task.id).map(mr => `[!${mr.iid}](${mr.url})`)]
      : []
    groups.set(title, [...(groups.get(title) ?? []), `- ${task.title}${refs.length ? ` (${refs.join(', ')})` : ''}`])
  }
  const order = [...new Set([...sections.map(s => s.title), text.other])]
  const markdown = order
    .filter(title => groups.has(title))
    .map(title => `## ${title}\n\n${groups.get(title)!.join('\n')}\n`)
    .join('\n')
  return { name: release.name, markdown }
}
