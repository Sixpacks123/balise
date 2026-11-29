import { sql } from 'drizzle-orm'
import { boolean, index, integer, jsonb, pgEnum, pgTable, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { projects } from './projects'
import { comments, tasks } from './tasks'
import { workspaces } from './workspaces'

export const gitlabSyncMode = pgEnum('gitlab_sync_mode', ['read', 'two_way'])
/** Which GitLab issues become tasks on their own in two-way mode: none, the open ones, or all */
export const gitlabImportState = pgEnum('gitlab_import_state', ['none', 'opened', 'all'])

export const gitlabLinks = pgTable('gitlab_links', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  projectId: uuid().notNull().unique().references(() => projects.id, { onDelete: 'cascade' }),
  gitlabProjectId: integer().notNull(),
  path: text().notNull(),
  webUrl: text().notNull(),
  mode: gitlabSyncMode().notNull().default('read'),
  /** Task status advances with its merge requests: draft, ready for review, merged */
  followMergeRequests: boolean().notNull().default(false),
  importState: gitlabImportState().notNull().default('opened'),
  /** An issue is imported only if it has all these labels */
  importLabels: text().array().notNull().default(sql`'{}'::text[]`),
  /** Every matching issue is to be imported by the next push job: set when two-way or the filter is turned on */
  importPendingAt: timestamp({ withTimezone: true }),
  lastSyncedAt: timestamp({ withTimezone: true }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  index().on(t.gitlabProjectId),
  uniqueIndex('gitlab_links_two_way_unique').on(t.gitlabProjectId).where(sql`${t.mode} = 'two_way'`)
])

export type GitlabPerson = { id: number, username: string, name: string }

export const gitlabItemKind = pgEnum('gitlab_item_kind', ['issue', 'merge_request', 'pipeline', 'tag', 'release', 'commit'])

export const gitlabItems = pgTable('gitlab_items', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  linkId: uuid().notNull().references(() => gitlabLinks.id, { onDelete: 'cascade' }),
  kind: gitlabItemKind().notNull(),
  externalId: text().notNull(),
  title: text().notNull(),
  state: text().notNull(),
  url: text().notNull(),
  ref: text(),
  author: text(),
  /** Commits only: matched to a member by email, as GitLab does not give the author's account */
  authorEmail: text(),
  taskId: uuid().references(() => tasks.id, { onDelete: 'set null' }),
  /** Merge requests only, from here to mergeStatus */
  draft: boolean().notNull().default(false),
  /** GitLab user id of the author, or of who pushed a commit */
  authorId: integer(),
  reviewers: jsonb().$type<GitlabPerson[]>().notNull().default([]),
  assignees: jsonb().$type<GitlabPerson[]>().notNull().default([]),
  targetBranch: text(),
  /** GitLab detailed_merge_status: mergeable, conflict, ci_still_running, discussions_not_resolved… */
  mergeStatus: text(),
  openedAt: timestamp({ withTimezone: true }),
  updatedAt: timestamp({ withTimezone: true }).notNull()
}, t => [
  unique().on(t.linkId, t.kind, t.externalId),
  index().on(t.workspaceId, t.taskId),
  index().on(t.workspaceId, t.kind, t.updatedAt)
])

/** Fields kept equal on both sides, as last agreed: the base of the three-way merge and the echo filter. */
export type GitlabIssueSnapshot = {
  title: string
  description: string
  closed: boolean
  dueDate: string | null
  /** GitLab user id of the first assignee */
  assignee: number | null
  /** Label names, without the scoped priority label */
  labels: string[]
  /** From the scoped label priority::low|medium|high|urgent */
  priority: 'low' | 'medium' | 'high' | 'urgent' | null
  /** Milestone title */
  milestone: string | null
}

export const gitlabTaskIssues = pgTable('gitlab_task_issues', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  linkId: uuid().notNull().references(() => gitlabLinks.id, { onDelete: 'cascade' }),
  taskId: uuid().notNull().unique().references(() => tasks.id, { onDelete: 'cascade' }),
  issueIid: integer().notNull(),
  url: text().notNull(),
  snapshot: jsonb().$type<GitlabIssueSnapshot>().notNull(),
  linkedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  syncedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  remoteUpdatedAt: timestamp({ withTimezone: true }).notNull(),
  pendingAt: timestamp({ withTimezone: true }),
  attempts: integer().notNull().default(0),
  nextAttemptAt: timestamp({ withTimezone: true }),
  lastError: text()
}, t => [
  unique().on(t.linkId, t.issueIid),
  index().on(t.nextAttemptAt)
])

/** Who wrote a comment: its side is the source of truth, the other side mirrors it. */
export const gitlabNoteOrigin = pgEnum('gitlab_note_origin', ['balise', 'gitlab'])

export const gitlabCommentNotes = pgTable('gitlab_comment_notes', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  taskIssueId: uuid().notNull().references(() => gitlabTaskIssues.id, { onDelete: 'cascade' }),
  commentId: uuid().unique().references(() => comments.id, { onDelete: 'set null' }),
  noteId: integer().notNull(),
  origin: gitlabNoteOrigin().notNull(),
  /** Text last synced, as the source side has it */
  body: text().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  unique().on(t.taskIssueId, t.noteId)
])

/** A task created in Balise, in a project synced two-way, waiting for the push job to create its issue */
export const gitlabIssueQueue = pgTable('gitlab_issue_queue', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  linkId: uuid().notNull().references(() => gitlabLinks.id, { onDelete: 'cascade' }),
  taskId: uuid().notNull().unique().references(() => tasks.id, { onDelete: 'cascade' }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  attempts: integer().notNull().default(0),
  nextAttemptAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  lastError: text()
}, t => [
  index().on(t.nextAttemptAt)
])

/** Issues whose task was unlinked or deleted in Balise: never imported again on their own */
export const gitlabSkippedIssues = pgTable('gitlab_skipped_issues', {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid().notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  linkId: uuid().notNull().references(() => gitlabLinks.id, { onDelete: 'cascade' }),
  issueIid: integer().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  unique().on(t.linkId, t.issueIid)
])
