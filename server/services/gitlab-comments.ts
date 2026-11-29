import { and, asc, eq, gte, inArray, isNotNull, isNull } from 'drizzle-orm'
import type { Db } from '../db'
import { comments, gitlabCommentNotes, members, tasks, users, type gitlabTaskIssues } from '../db/schema'
import { logActivity } from './activity'
import { noticeComment } from './comments'
import type { GitlabClient, GitlabLink, GitlabNote } from './gitlab'

type TaskIssue = Pick<typeof gitlabTaskIssues.$inferSelect, 'id' | 'taskId' | 'issueIid' | 'linkedAt'>

const marker = (commentId: string) => `<!-- balise:comment:${commentId} -->`
const markerPattern = /\n*<!-- balise:comment:([\w-]+) -->\s*$/

/** A Balise comment as a GitLab note: written by the service account, so it names its author and carries its id. */
export function noteBody(comment: { id: string, body: string }, authorName: string | null) {
  return `**${authorName ?? 'Someone'}** via Balise:\n\n${comment.body}\n\n${marker(comment.id)}`
}

/** A GitLab note as a Balise comment: the author is the member with that GitLab account, or named in the text. */
export function commentBody(note: GitlabNote, authorKnown: boolean) {
  return authorKnown ? note.body : `**@${note.author.username}** on GitLab:\n\n${note.body}`
}

/**
 * Mirrors the comments of a linked task and the notes of its issue, after the link was made. Each comment has one
 * source: a Balise comment is created, edited and deleted in GitLab; a GitLab note is created and edited in Balise.
 * System notes (label changes…) and internal notes stay in GitLab.
 */
export async function syncComments(db: Db, client: GitlabClient, link: GitlabLink, issue: TaskIssue) {
  const { workspaceId } = link
  const mirrors = await db.select().from(gitlabCommentNotes).where(and(eq(gitlabCommentNotes.workspaceId, workspaceId), eq(gitlabCommentNotes.taskIssueId, issue.id)))

  const local = await db
    .select({ id: comments.id, body: comments.body, authorName: users.name })
    .from(comments)
    .leftJoin(users, eq(users.id, comments.authorId))
    .where(and(eq(comments.workspaceId, workspaceId), eq(comments.taskId, issue.taskId), gte(comments.createdAt, issue.linkedAt)))
    .orderBy(asc(comments.createdAt))
  const notes = (await client.listNotes(link.gitlabProjectId, issue.issueIid)).filter(note => !note.system && !note.internal && !note.confidential)

  for (const comment of local) {
    const mirror = mirrors.find(m => m.commentId === comment.id)
    if (mirror?.origin === 'gitlab') {
      continue
    }
    // A note this sync wrote but did not record yet, if a webhook ran in between.
    const written = notes.find(note => note.body.match(markerPattern)?.[1] === comment.id)
    if (!mirror && written) {
      await db.insert(gitlabCommentNotes).values({ workspaceId, taskIssueId: issue.id, commentId: comment.id, noteId: written.id, origin: 'balise', body: comment.body }).onConflictDoNothing()
      continue
    }
    if (!mirror) {
      const note = await client.createNote(link.gitlabProjectId, issue.issueIid, noteBody(comment, comment.authorName))
      await db.insert(gitlabCommentNotes).values({ workspaceId, taskIssueId: issue.id, commentId: comment.id, noteId: note.id, origin: 'balise', body: comment.body })
    } else if (mirror.body !== comment.body) {
      await client.updateNote(link.gitlabProjectId, issue.issueIid, mirror.noteId, noteBody(comment, comment.authorName))
      await db.update(gitlabCommentNotes).set({ body: comment.body }).where(and(eq(gitlabCommentNotes.workspaceId, workspaceId), eq(gitlabCommentNotes.id, mirror.id)))
    }
  }

  for (const mirror of mirrors.filter(m => m.origin === 'balise' && m.commentId === null)) {
    await client.deleteNote(link.gitlabProjectId, issue.issueIid, mirror.noteId).catch((error: { status?: number }) => {
      if (error.status !== 404) throw error
    })
    await db.delete(gitlabCommentNotes).where(and(eq(gitlabCommentNotes.workspaceId, workspaceId), eq(gitlabCommentNotes.id, mirror.id)))
  }

  const authors = await gitlabAuthors(db, workspaceId, notes.map(note => note.author.id))
  for (const note of notes) {
    if (markerPattern.test(note.body)) {
      continue
    }
    const mirror = mirrors.find(m => m.noteId === note.id)
    const authorId = authors.get(note.author.id) ?? null
    if (mirror?.commentId && mirror.body !== note.body) {
      await db.transaction(async (tx) => {
        await tx.update(comments).set({ body: commentBody(note, !!authorId), updatedAt: new Date() }).where(and(eq(comments.workspaceId, workspaceId), eq(comments.id, mirror.commentId!)))
        await tx.update(gitlabCommentNotes).set({ body: note.body }).where(and(eq(gitlabCommentNotes.workspaceId, workspaceId), eq(gitlabCommentNotes.id, mirror.id)))
        await logActivity(tx, { workspaceId, actorId: null, entityType: 'comment', entityId: mirror.commentId!, action: 'updated', data: { taskId: issue.taskId, source: 'gitlab' } })
      })
    } else if (!mirror && new Date(note.created_at) >= issue.linkedAt) {
      await db.transaction(async (tx) => {
        const [comment] = await tx.insert(comments).values({ workspaceId, taskId: issue.taskId, authorId, body: commentBody(note, !!authorId), createdAt: new Date(note.created_at) }).returning({ id: comments.id })
        await tx.insert(gitlabCommentNotes).values({ workspaceId, taskIssueId: issue.id, commentId: comment!.id, noteId: note.id, origin: 'gitlab', body: note.body })
        await logActivity(tx, { workspaceId, actorId: null, entityType: 'comment', entityId: comment!.id, action: 'created', data: { taskId: issue.taskId, source: 'gitlab' } })
        const [task] = await tx.select({ id: tasks.id, projectId: tasks.projectId }).from(tasks).where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.id, issue.taskId)))
        await noticeComment(tx, authorId, workspaceId, task!, comment!.id, note.body)
      })
    }
  }
}

async function gitlabAuthors(db: Db, workspaceId: string, gitlabUserIds: number[]) {
  if (!gitlabUserIds.length) {
    return new Map<number, string>()
  }
  const rows = await db
    .select({ userId: members.userId, gitlabUserId: users.gitlabUserId })
    .from(members)
    .innerJoin(users, eq(users.id, members.userId))
    .where(and(eq(members.workspaceId, workspaceId), isNotNull(users.gitlabUserId), inArray(users.gitlabUserId, gitlabUserIds), isNull(users.disabledAt)))
  return new Map(rows.map(row => [row.gitlabUserId!, row.userId]))
}
