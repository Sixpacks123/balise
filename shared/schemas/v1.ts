import * as z from 'zod'
import { isTimeZone, quickLocales } from '../quick-task'
import { agentAccesses } from './agents'
import { gitlabItemKinds } from './gitlab'
import { projectKeySchema, projectKinds } from './projects'
import { handoffSchema, labelColors, taskPriorities, taskRecurrences, taskRefSchema, taskStatuses } from './tasks'
import { approvalDecisions, approvalModes, approvalStatuses } from './approvals'
import { epicStatuses } from './epics'
import { decisionStatuses, riskLevels, riskStatuses } from './registers'
import { createWebhookSchema, updateWebhookSchema, webhookEvents } from './webhooks'
import { roles, tokenScopes } from './workspaces'

const status = z.enum(taskStatuses)
const priority = z.enum(taskPriorities)
const assignee = z.union([z.literal('me'), z.email().trim().toLowerCase()])

const csv = <T extends z.ZodType>(item: T) => z.preprocess(
  value => typeof value === 'string' ? value.split(',').map(part => part.trim()).filter(Boolean) : value,
  z.array(item)
)

export const v1CreateTaskSchema = z.object({
  project: projectKeySchema.describe('Project key, e.g. BAL'),
  parent: taskRefSchema.nullable().default(null).describe('Parent task in the same project, to create a subtask'),
  title: z.string().trim().min(1).max(300).optional().describe('Required unless quick is given'),
  quick: z.string().trim().min(1).max(1000).optional().describe('One line read like the quick add of Balise: "Fix the login tomorrow @paul #bug !p1 ^beta". @member (email, full name, unique first name or me; with access to the project), #label, !p1 to !p4 or !urgent/!high/!medium/!low, ^milestone, and a date (today, tomorrow, friday, next friday, in 3 days, by 12/15, 2026-12-15, also in French); the rest is the title. What it finds replaces the other fields, labels add up'),
  timeZone: z.string().refine(isTimeZone, 'Unknown time zone').default('UTC').describe('IANA time zone that relative dates in quick are read in, e.g. Europe/Paris'),
  locale: z.enum(quickLocales).default('en').describe('Order of a numeric date in quick: en reads 12/15, fr reads 15/12'),
  description: z.string().max(20000).default('').describe('Markdown'),
  status: status.default('todo'),
  priority: priority.default('none'),
  assignee: assignee.nullable().default(null).describe('Member email, or "me"'),
  due: z.iso.date().nullable().default(null).describe('Due date, YYYY-MM-DD'),
  repeat: z.enum(taskRecurrences).nullable().default(null).describe('Create the next occurrence when the task is done'),
  labels: z.array(z.string().trim().min(1)).max(20).default([]).describe('Existing label names'),
  milestone: z.string().trim().min(1).nullable().default(null).describe('Milestone name in the project'),
  cycle: z.string().trim().min(1).nullable().default(null).describe('Cycle name in the project'),
  epic: z.string().trim().min(1).max(200).nullable().default(null).describe('Epic id or title, in the same project'),
  releases: z.array(z.string().trim().min(1)).max(20).default([]).describe('Release names in the project')
}).refine(task => task.title || task.quick, { message: 'Give a title or quick', path: ['title'] })

export const v1UpdateTaskSchema = z.object({
  parent: taskRefSchema.nullable().optional().describe('Parent task in the same project, or null to detach'),
  title: z.string().trim().min(1).max(300).optional(),
  description: z.string().max(20000).optional().describe('Markdown, replaces the current description'),
  status: status.optional(),
  priority: priority.optional(),
  assignee: assignee.nullable().optional().describe('Member email, "me", or null to unassign'),
  due: z.iso.date().nullable().optional().describe('YYYY-MM-DD, or null to clear'),
  repeat: z.enum(taskRecurrences).nullable().optional().describe('daily, weekly, monthly, or null to stop repeating'),
  labels: z.array(z.string().trim().min(1)).max(20).optional().describe('Replaces all labels'),
  milestone: z.string().trim().min(1).nullable().optional().describe('Milestone name, or null to clear'),
  cycle: z.string().trim().min(1).nullable().optional().describe('Cycle name, or null to clear'),
  epic: z.string().trim().min(1).max(200).nullable().optional().describe('Epic id or title in the same project, or null to clear'),
  releases: z.array(z.string().trim().min(1)).max(20).optional().describe('Replaces all releases'),
  blockedBy: z.array(taskRefSchema).max(50).optional().describe('References of the tasks blocking this one, replaces all, e.g. ["API-3"]')
})

export const v1TaskRefParamsSchema = z.object({
  ref: taskRefSchema.describe('Task reference, e.g. BAL-12')
})

export const v1TaskDetailQuerySchema = z.object({
  comments: z.coerce.number().int().min(0).max(500).default(20).describe('How many of the latest comments to return')
})

export const v1RelatedParamsSchema = v1TaskRefParamsSchema.extend({
  other: taskRefSchema.describe('Reference of the other task')
})

export const v1TaskLinkSchema = z.object({
  task: taskRefSchema.describe('Reference of the other task, e.g. API-3')
})

export const v1ProjectParamsSchema = z.object({
  key: projectKeySchema
})

export const v1CreateProjectSchema = z.object({
  key: projectKeySchema.describe('2 to 10 letters or digits, used in task references'),
  name: z.string().trim().min(1).max(100),
  description: z.string().max(5000).default(''),
  kind: z.enum(projectKinds).default('development').describe('general turns off cycles, GitLab and releases, for work outside software development')
})

export const v1CreateLabelSchema = z.object({
  name: z.string().trim().min(1).max(50),
  color: z.enum(labelColors).default('neutral')
})

export const v1ReminderSchema = z.object({
  at: z.iso.datetime({ offset: true }).describe('When to remind the token owner, ISO 8601 with time zone, e.g. 2026-12-01T09:00:00+01:00')
})

export const v1Reminder = z.object({
  task: z.string(),
  at: z.string()
})

export const v1CommentSchema = z.object({
  body: z.string().trim().min(1).max(20000).describe('Markdown')
})

export const v1Me = z.object({
  workspace: z.string(),
  user: z.string().describe('Email of the token owner, or name of the agent'),
  owner: z.string().nullable().describe('For an agent token: email of the person it works for'),
  role: z.enum(roles),
  scopes: z.array(z.enum(tokenScopes)),
  agent: z.enum(agentAccesses).nullable().describe('Access of an agent token: read, contribute (work on tasks) or manage (also plan, label, delete, publish). Null for a person\'s token')
})

export const v1Project = z.object({
  key: z.string(),
  name: z.string(),
  description: z.string(),
  kind: z.enum(projectKinds).describe('general: no cycles, GitLab or releases'),
  archived: z.boolean()
})

export const v1ProjectSummary = v1Project.extend({
  lead: z.string().nullable().describe('Email of the project lead'),
  done: z.number().describe('Tasks done, canceled ones left out'),
  total: z.number().describe('Tasks, canceled ones left out'),
  overdue: z.number().describe('Open tasks past their due date'),
  health: z.enum(['on_track', 'needs_attention', 'at_risk']).nullable().describe('Worst health of the open milestones and releases'),
  next: z.object({ kind: z.enum(['milestone', 'release']), name: z.string(), date: z.string() }).nullable().describe('Nearest dated open milestone or release, possibly late'),
  lastActivity: z.string().describe('Last change of a task, or creation of the project')
})

export const v1Member = z.object({
  email: z.string(),
  name: z.string(),
  role: z.enum(roles),
  agent: z.boolean().describe('A coding agent acting for a person, not a person')
})

export const v1Label = z.object({
  name: z.string(),
  color: z.enum(labelColors)
})

export const v1Task = z.object({
  ref: z.string(),
  parent: z.string().nullable().describe('Parent task reference'),
  title: z.string(),
  status,
  priority,
  assignee: z.string().nullable().describe('Member email'),
  due: z.string().nullable(),
  repeat: z.enum(taskRecurrences).nullable(),
  labels: z.array(z.string()),
  milestone: z.string().nullable(),
  cycle: z.string().nullable(),
  epic: z.string().nullable().describe('Epic title'),
  releases: z.array(z.string()),
  blockedBy: z.array(z.string()).describe('References of unfinished or finished tasks blocking this one'),
  updated: z.string()
})

export const v1TaskQuerySchema = z.object({
  project: projectKeySchema.optional().describe('Project key, e.g. BAL'),
  status: csv(status).optional().describe('One or more statuses, comma separated in a query string'),
  assignee: assignee.optional().describe('Member email, or "me"'),
  label: z.string().trim().min(1).optional().describe('Label name'),
  milestone: z.string().trim().min(1).optional().describe('Milestone name, requires project'),
  cycle: z.string().trim().min(1).optional().describe('Cycle name, requires project'),
  release: z.string().trim().min(1).optional().describe('Release name, requires project'),
  parent: taskRefSchema.optional().describe('Keep subtasks of this task, e.g. BAL-12'),
  q: z.string().trim().max(200).optional().describe('Text searched in task titles'),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().regex(/^\d+$/).optional().describe('next of the previous page'),
  fields: csv(v1Task.keyof()).optional().describe('Keep only these fields of each task, comma separated in a query string; ref is always kept')
})

export const v1Comment = z.object({
  author: z.string().nullable().describe('Author name'),
  body: z.string(),
  at: z.string()
})

export const v1GitlabItem = z.object({
  kind: z.enum(gitlabItemKinds),
  id: z.string().describe('Issue or MR iid, pipeline id, tag or release name'),
  title: z.string(),
  state: z.string(),
  ref: z.string().nullable().describe('Branch or tag'),
  task: z.string().nullable().describe('Linked task reference, found in the title, branch or description'),
  url: z.string(),
  updated: z.string(),
  draft: z.boolean().optional().describe('Merge requests only'),
  reviewers: z.array(z.string()).optional().describe('Merge requests only: GitLab usernames'),
  pipeline: z.string().nullable().optional().describe('Merge requests only: status of the latest pipeline'),
  mergeStatus: z.string().nullable().optional().describe('Merge requests only: GitLab detailed merge status, e.g. mergeable, conflict')
})

export const v1MyMergeRequest = z.object({
  id: z.string().describe('Merge request iid'),
  project: z.string().describe('Project key'),
  title: z.string(),
  draft: z.boolean(),
  branch: z.string().nullable().describe('Source branch'),
  target: z.string().nullable().describe('Target branch'),
  author: z.string().nullable().describe('GitLab username'),
  reviewers: z.array(z.string()).describe('GitLab usernames'),
  pipeline: z.string().nullable().describe('Status of the latest pipeline'),
  mergeStatus: z.string().nullable().describe('GitLab detailed merge status, e.g. mergeable, conflict, not_approved'),
  roles: z.array(z.enum(['reviewer', 'assignee', 'author'])).describe('Why it is yours'),
  task: z.string().nullable(),
  url: z.string(),
  opened: z.string().nullable().describe('When the merge request was opened'),
  updated: z.string()
})

export const v1GitlabQuerySchema = z.object({
  kind: z.enum(gitlabItemKinds).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(30)
})

export const v1GitlabIssue = z.object({
  iid: z.number().describe('Issue number in the GitLab project'),
  url: z.string(),
  pending: z.boolean().describe('Task changes not yet written to GitLab'),
  error: z.string().nullable().describe('Last error while writing to GitLab')
})

export const v1GitlabMergeRequest = z.object({
  iid: z.number().describe('Merge request number in the GitLab project'),
  url: z.string(),
  branch: z.string()
})

export const v1StartTaskSchema = z.object({
  force: z.boolean().default(false).describe('Take the task even if someone else is assigned. Only when the user asks.')
})

export const v1SubmitTaskSchema = handoffSchema.extend({
  done: handoffSchema.shape.done.unwrap().min(1).describe('What was done, one short line each')
})

export const v1GitlabIssueSchema = z.object({
  iid: z.coerce.number().int().positive().describe('Issue number in the GitLab project (iid)')
})

export const v1TaskDetail = v1Task.extend({
  description: z.string(),
  subtasks: z.array(v1Task.pick({ ref: true, title: true, status: true })),
  blocks: z.array(z.string()).describe('References of the tasks this one blocks'),
  comments: z.array(v1Comment).describe('Latest comments, oldest first'),
  commentCount: z.number().describe('All comments of the task, to know if some were left out'),
  gitlab: z.array(v1GitlabItem.omit({ task: true })).describe('GitLab issues and merge requests that mention the task'),
  issue: v1GitlabIssue.nullable().describe('GitLab issue kept in sync with the task, in a project synced two-way'),
  related: z.array(z.string()).describe('References of related tasks'),
  duplicateOf: z.string().nullable().describe('Original task, when this one is a duplicate'),
  duplicates: z.array(z.string()).describe('References of the duplicates of this task')
})

export const v1Handoff = z.object({
  done: z.array(z.string()),
  files: z.array(z.string()),
  remaining: z.array(z.string()),
  risks: z.array(z.string()),
  author: z.string().nullable().describe('Who wrote it, the agent that worked or a person'),
  at: z.string()
}).describe('Latest handoff, left by whoever worked on the task last: start from it; comments are those written after it')

export const v1StartedTask = v1TaskDetail.extend({
  handoff: v1Handoff.nullable(),
  branch: z.string().nullable().describe('Git branch to work on, when the project is linked to GitLab'),
  mergeRequest: z.string().nullable().describe('URL of the open merge request of the task')
})

export const v1TaskContext = v1StartedTask.extend({
  project: z.object({ key: z.string(), name: z.string() }),
  parentTask: v1Task.pick({ ref: true, title: true, status: true }).extend({ description: z.string() }).nullable(),
  blockers: z.array(v1Task.pick({ ref: true, title: true, status: true })).describe('Tasks blocking this one'),
  epicDetail: z.object({ title: z.string(), description: z.string() }).nullable(),
  workspaceLabels: z.array(z.string()).describe('Label names usable in update_task labels')
})

export const v1Milestone = z.object({
  name: z.string(),
  description: z.string(),
  target: z.string().nullable().describe('Target date'),
  closed: z.boolean(),
  done: z.number().describe('Tasks done'),
  total: z.number().describe('Tasks, canceled excluded'),
  health: z.enum(['on_track', 'needs_attention', 'at_risk']).nullable().describe('Done share against time gone until the target date; null without target date or tasks, or once finished')
})

export const v1Cycle = z.object({
  name: z.string(),
  start: z.string(),
  end: z.string(),
  shared: z.boolean().describe('Shared by every project of the workspace; done and total count all its tasks'),
  done: z.number(),
  total: z.number()
})

export const v1Release = z.object({
  name: z.string(),
  description: z.string(),
  target: z.string().nullable(),
  released: z.string().nullable().describe('Release time, null while planned'),
  gitlab: z.string().nullable().describe('GitLab release whose tag is the release name'),
  done: z.number(),
  total: z.number(),
  health: z.enum(['on_track', 'needs_attention', 'at_risk']).nullable().describe('Done share against time gone until the target date; null without target date or tasks, or once finished')
})

export const v1Roadmap = z.object({
  milestones: z.array(v1Milestone),
  cycles: z.array(v1Cycle),
  releases: z.array(v1Release)
})

export const v1CreateMilestoneSchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().max(5000).default(''),
  target: z.iso.date().nullable().default(null).describe('YYYY-MM-DD')
})

export const v1UpdateMilestoneFields = z.object({
  description: z.string().max(5000).optional(),
  target: z.iso.date().nullable().optional(),
  closed: z.boolean().optional()
})

export const v1UpdateMilestoneSchema = v1UpdateMilestoneFields.refine(value => Object.values(value).some(v => v !== undefined), { message: 'Nothing to update' })

export const v1CreateCycleSchema = z.object({
  name: z.string().trim().min(1).max(100),
  start: z.iso.date().describe('YYYY-MM-DD'),
  end: z.iso.date().describe('YYYY-MM-DD')
}).refine(value => value.start <= value.end, { message: 'A cycle ends after it starts', path: ['end'] })

export const v1CreateReleaseSchema = z.object({
  name: z.string().trim().min(1).max(100).describe('Version, e.g. v1.2.0'),
  description: z.string().max(5000).default(''),
  target: z.iso.date().nullable().default(null).describe('YYYY-MM-DD')
})

export const v1UpdateReleaseFields = z.object({
  description: z.string().max(5000).optional(),
  target: z.iso.date().nullable().optional(),
  released: z.boolean().optional().describe('true marks the release as shipped now'),
  notes: z.string().max(50000).optional().describe('Release notes in Markdown, used as the GitLab release description when published')
})

export const v1UpdateReleaseSchema = v1UpdateReleaseFields.refine(value => Object.values(value).some(v => v !== undefined), { message: 'Nothing to update' })

export const v1ReleaseNotesQuerySchema = z.object({
  locale: z.enum(['en', 'fr']).default('en').describe('Language of the section titles'),
  refs: z.stringbool().default(true).describe('false hides task references and merge requests, for a customer-facing version')
})

export const v1ReleaseNotes = z.object({
  release: z.string(),
  saved: z.string().describe('Notes saved on the release, empty if none'),
  draft: z.string().describe('Markdown generated from the finished tasks, grouped by label')
})

export const v1PlanningParamsSchema = z.object({
  key: projectKeySchema,
  name: z.string().trim().min(1).max(100)
})

export const v1TodoQuerySchema = z.object({
  done: z.stringbool().default(false).describe('true lists the 100 most recently done to-dos instead of the open ones')
})

export const v1CreateTodoSchema = z.object({
  title: z.string().trim().min(1).max(300),
  notes: z.string().max(20000).default(''),
  due: z.iso.date().nullable().default(null).describe('YYYY-MM-DD')
})

export const v1UpdateTodoSchema = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  notes: z.string().max(20000).optional(),
  due: z.iso.date().nullable().optional().describe('YYYY-MM-DD, or null to clear'),
  done: z.boolean().optional()
})

export const v1TodoParamsSchema = z.object({
  id: z.uuid().describe('To-do id')
})

export const v1Todo = z.object({
  id: z.string(),
  title: z.string(),
  notes: z.string(),
  due: z.string().nullable(),
  done: z.boolean()
})

const epicRef = z.string().trim().min(1).max(200)

export const v1EpicParamsSchema = z.object({
  key: projectKeySchema.describe('Project key, e.g. BAL'),
  epic: epicRef.describe('Epic id or title')
})

export const v1CreateEpicSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(20000).default('').describe('Markdown'),
  status: z.enum(epicStatuses).default('planned'),
  parent: epicRef.nullable().default(null).describe('Parent epic id or title, to nest this epic'),
  labels: z.array(z.string().trim().min(1)).max(20).default([]).describe('Existing label names, to group epics by label')
})

export const v1UpdateEpicFields = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(20000).optional(),
  status: z.enum(epicStatuses).optional(),
  parent: epicRef.nullable().optional().describe('Parent epic id or title, or null for the top level'),
  labels: z.array(z.string().trim().min(1)).max(20).optional().describe('Replaces all labels')
})

export const v1UpdateEpicSchema = v1UpdateEpicFields.refine(value => Object.values(value).some(v => v !== undefined), { message: 'Nothing to update' })

export const v1Epic = z.object({
  id: z.string(),
  title: z.string(),
  status: z.enum(epicStatuses),
  parent: z.string().nullable().describe('Parent epic title'),
  labels: z.array(z.string()).describe('Label names'),
  done: z.number().describe('Tasks done, sub-epics included'),
  total: z.number().describe('Tasks, canceled excluded, sub-epics included')
})

export const v1EpicDetail = v1Epic.extend({
  description: z.string(),
  epics: z.array(z.string()).describe('Titles of the direct sub-epics'),
  tasks: z.array(v1Task.pick({ ref: true, title: true, status: true })).describe('Tasks directly in this epic')
})

export const v1MeetingParamsSchema = z.object({
  key: projectKeySchema.describe('Project key, e.g. BAL'),
  id: z.uuid().describe('Meeting id')
})

const meetingFields = {
  title: z.string().trim().min(1).max(200),
  start: z.iso.datetime({ offset: true }).describe('Start, ISO 8601 with time zone, e.g. 2026-12-01T09:00:00+01:00'),
  minutes: z.number().int().min(5).max(24 * 60).describe('Duration in minutes'),
  location: z.string().trim().max(500).describe('Room or video call link'),
  participants: z.array(assignee).max(100).describe('Member emails, or "me"'),
  guests: z.array(z.string().trim().min(1).max(100)).max(50).describe('Names of participants without an account'),
  agenda: z.array(z.string().trim().min(1).max(500)).max(50),
  notes: z.string().max(100000).describe('Minutes in Markdown. Lines "Action: do something @name 05/12" can become tasks with meeting_to_tasks')
}

export const v1CreateMeetingSchema = z.object({
  ...meetingFields,
  minutes: meetingFields.minutes.default(60),
  location: meetingFields.location.default(''),
  participants: meetingFields.participants.default([]),
  guests: meetingFields.guests.default([]),
  agenda: meetingFields.agenda.default([]),
  notes: meetingFields.notes.default('')
})

export const v1UpdateMeetingFields = z.object(meetingFields).partial()

export const v1UpdateMeetingSchema = v1UpdateMeetingFields.refine(value => Object.values(value).some(v => v !== undefined), { message: 'Nothing to update' })

export const v1MeetingTasksSchema = z.object({
  actions: z.array(z.string().trim().min(1).max(1000)).min(1).max(100).describe('Texts of the actions to turn into tasks, as get_meeting lists them')
})

export const v1Meeting = z.object({
  id: z.string(),
  title: z.string(),
  start: z.string(),
  minutes: z.number(),
  location: z.string(),
  participants: z.array(z.string()).describe('Member emails'),
  guests: z.array(z.string()),
  agenda: z.array(z.string())
})

export const v1MeetingDetail = v1Meeting.extend({
  notes: z.string(),
  actions: z.array(z.object({
    text: z.string().describe('Identifies the action line'),
    title: z.string(),
    assignee: z.string().nullable().describe('Email of the mentioned member'),
    due: z.string().nullable(),
    task: z.string().nullable().describe('Reference of the task it became')
  }))
})
export const v1WebhookParamsSchema = z.object({
  id: z.uuid()
})

export const v1CreateWebhookSchema = createWebhookSchema.omit({ projectIds: true }).extend({
  url: createWebhookSchema.shape.url.describe('Receives a POST for each event. Private addresses are refused.'),
  projects: z.array(projectKeySchema).max(500).default([]).describe('Project keys; empty for every project')
})

export const v1UpdateWebhookSchema = updateWebhookSchema.omit({ projectIds: true }).extend({
  projects: z.array(projectKeySchema).max(500).optional().describe('Replaces the projects; empty for every project'),
  enabled: updateWebhookSchema.shape.enabled.describe('true turns back on a webhook disabled after failures')
})

export const v1Webhook = z.object({
  id: z.string(),
  name: z.string(),
  url: z.string(),
  events: z.array(z.enum(webhookEvents)),
  projects: z.array(z.string()).describe('Project keys; empty for every project'),
  enabled: z.boolean(),
  failures: z.number().describe('Deliveries failed after every retry, in a row'),
  disabledReason: z.string().nullable()
})

export const v1WebhookCreated = v1Webhook.extend({
  secret: z.string().describe('HMAC key of X-Balise-Signature. Shown once.')
})

export const v1WebhookDelivery = z.object({
  id: z.string(),
  event: z.string(),
  status: z.enum(['pending', 'success', 'failed']),
  attempts: z.number(),
  http: z.number().nullable().describe('HTTP status of the last attempt'),
  ms: z.number().nullable().describe('Duration of the last attempt'),
  error: z.string().nullable(),
  at: z.string(),
  next: z.string().nullable().describe('Next attempt of a pending delivery')
})

const webhookHead = {
  at: z.string().describe('Time of the event'),
  actor: z.string().nullable().describe('Email of the member, null for GitLab or Balise itself')
}

/** Bodies POSTed to webhooks, by event. The task is read when the delivery is queued, about a minute after the event. */
export const v1WebhookPayloads = {
  'task.created': z.object({ event: z.literal('task.created'), ...webhookHead, task: v1Task }),
  'task.updated': z.object({ event: z.literal('task.updated'), ...webhookHead, task: v1Task, changes: z.array(z.string()).describe('Changed fields') }),
  'task.done': z.object({ event: z.literal('task.done'), ...webhookHead, task: v1Task, changes: z.array(z.string()) }),
  'task.deleted': z.object({ event: z.literal('task.deleted'), ...webhookHead, task: z.object({ ref: z.string(), title: z.string() }) }),
  'comment.created': z.object({ event: z.literal('comment.created'), ...webhookHead, task: v1Task, comment: v1Comment }),
  'release.released': z.object({ event: z.literal('release.released'), ...webhookHead, project: z.string().nullable().describe('Project key'), release: v1Release }),
  'ping': z.object({ event: z.literal('ping'), at: z.string(), webhook: z.string().describe('Webhook name') })
}

const riskLevel = z.enum(riskLevels)
const planName = z.string().trim().min(1)

export const v1RegisterParamsSchema = z.object({
  key: projectKeySchema.describe('Project key, e.g. BAL'),
  id: z.uuid().describe('Risk or decision id')
})

export const v1CreateRiskSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(20000).default(''),
  probability: riskLevel.default('medium'),
  impact: riskLevel.default('medium'),
  owner: assignee.nullable().default(null).describe('Member email, or "me"'),
  mitigation: z.string().max(20000).default('').describe('What is done to reduce the risk; its first line becomes the task title with risk_to_task'),
  status: z.enum(riskStatuses).default('open'),
  review: z.iso.date().nullable().default(null).describe('Next review date, YYYY-MM-DD'),
  milestone: planName.nullable().default(null).describe('Milestone name in the project'),
  release: planName.nullable().default(null).describe('Release name in the project')
})

export const v1UpdateRiskFields = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(20000).optional(),
  probability: riskLevel.optional(),
  impact: riskLevel.optional(),
  owner: assignee.nullable().optional().describe('Member email, "me", or null'),
  mitigation: z.string().max(20000).optional(),
  status: z.enum(riskStatuses).optional(),
  review: z.iso.date().nullable().optional(),
  milestone: planName.nullable().optional(),
  release: planName.nullable().optional()
})

export const v1UpdateRiskSchema = v1UpdateRiskFields.refine(value => Object.values(value).some(v => v !== undefined), { message: 'Nothing to update' })

export const v1Risk = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  probability: riskLevel,
  impact: riskLevel,
  criticality: riskLevel.describe('Probability times impact: high from 6, medium from 3, scoring low 1, medium 2, high 3'),
  status: z.enum(riskStatuses),
  owner: z.string().nullable().describe('Member email'),
  mitigation: z.string(),
  task: z.string().nullable().describe('Reference of the mitigation task'),
  review: z.string().nullable(),
  milestone: z.string().nullable(),
  release: z.string().nullable()
})

export const v1CreateDecisionSchema = z.object({
  title: z.string().trim().min(1).max(200),
  context: z.string().max(20000).default('').describe('Why a decision was needed'),
  decision: z.string().max(20000).default('').describe('What was decided'),
  date: z.iso.date().nullable().default(null).describe('Day of the decision, YYYY-MM-DD'),
  decider: assignee.nullable().default(null).describe('Member email, or "me"'),
  status: z.enum(decisionStatuses).default('proposed'),
  supersededBy: z.uuid().nullable().default(null).describe('Id of the decision that replaces this one; sets the status to superseded'),
  tasks: z.array(taskRefSchema).max(50).default([]).describe('Linked tasks of the project')
})

export const v1UpdateDecisionFields = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  context: z.string().max(20000).optional(),
  decision: z.string().max(20000).optional(),
  date: z.iso.date().nullable().optional(),
  decider: assignee.nullable().optional(),
  status: z.enum(decisionStatuses).optional(),
  supersededBy: z.uuid().nullable().optional(),
  tasks: z.array(taskRefSchema).max(50).optional().describe('Replaces all linked tasks')
})

export const v1UpdateDecisionSchema = v1UpdateDecisionFields.refine(value => Object.values(value).some(v => v !== undefined), { message: 'Nothing to update' })

export const v1Decision = z.object({
  id: z.string(),
  title: z.string(),
  context: z.string(),
  decision: z.string(),
  date: z.string().nullable(),
  decider: z.string().nullable().describe('Member email'),
  status: z.enum(decisionStatuses),
  supersededBy: z.string().nullable().describe('Id of the replacing decision'),
  tasks: z.array(z.string()).describe('Task references')
})

export const v1RequestApprovalSchema = z.object({
  approvers: z.array(z.email().trim().toLowerCase()).min(1).max(20).describe('Emails of members or guests who can see the project'),
  message: z.string().trim().max(2000).default(''),
  mode: z.enum(approvalModes).default('all').describe('all: every approver must approve; any: one approval is enough'),
  restartOnChange: z.boolean().default(false).describe('Ask again when the description changes after approval')
})

export const v1DecideApprovalSchema = z.object({
  decision: z.enum(approvalDecisions),
  comment: z.string().trim().max(2000).default('').describe('Required when rejecting')
}).refine(value => value.decision === 'approved' || value.comment, { message: 'Say why when rejecting', path: ['comment'] })

export const v1Approval = z.object({
  id: z.string(),
  status: z.enum(approvalStatuses).describe('outdated: asked again after the description changed'),
  mode: z.enum(approvalModes),
  requester: z.string().nullable().describe('Requester email'),
  message: z.string(),
  created: z.string(),
  approvers: z.array(z.object({
    email: z.string(),
    decision: z.enum(approvalDecisions).nullable(),
    comment: z.string(),
    decided: z.string().nullable()
  }))
})

export const v1PendingApproval = z.object({
  ref: z.string(),
  title: z.string(),
  requester: z.string().nullable().describe('Requester name'),
  message: z.string(),
  since: z.string()
})

export const v1Error = z.object({
  status: z.number(),
  message: z.string()
})

export type V1TaskQuery = z.output<typeof v1TaskQuerySchema>
export type V1CreateTask = z.output<typeof v1CreateTaskSchema>
export type V1UpdateTask = z.output<typeof v1UpdateTaskSchema>
export type V1Task = z.output<typeof v1Task>
export type V1TaskDetail = z.output<typeof v1TaskDetail>
export type V1GitlabQuery = z.output<typeof v1GitlabQuerySchema>
export type V1CreateEpic = z.output<typeof v1CreateEpicSchema>
export type V1UpdateEpic = z.output<typeof v1UpdateEpicFields>
export type V1CreateMeeting = z.output<typeof v1CreateMeetingSchema>
export type V1UpdateMeeting = z.output<typeof v1UpdateMeetingFields>
export type V1CreateRisk = z.output<typeof v1CreateRiskSchema>
export type V1UpdateRisk = z.output<typeof v1UpdateRiskFields>
export type V1CreateDecision = z.output<typeof v1CreateDecisionSchema>
export type V1UpdateDecision = z.output<typeof v1UpdateDecisionFields>
export type V1CreateTodo = z.output<typeof v1CreateTodoSchema>
export type V1UpdateTodo = z.output<typeof v1UpdateTodoSchema>
export type V1CreateWebhook = z.output<typeof v1CreateWebhookSchema>
export type V1UpdateWebhook = z.output<typeof v1UpdateWebhookSchema>
