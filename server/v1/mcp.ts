import { createError } from 'nuxt/server'
import * as z from 'zod'
import type { AgentAccess } from '#shared/schemas/agents'
import { projectKeySchema } from '#shared/schemas/projects'
import { taskRefSchema, taskStatuses } from '#shared/schemas/tasks'
import { v1RelatedParamsSchema, v1Task, v1TaskDetailQuerySchema, v1StartTaskSchema, v1SubmitTaskSchema, v1TaskLinkSchema, v1ReleaseNotesQuerySchema, v1CreateEpicSchema, v1EpicParamsSchema, v1UpdateEpicFields, v1CommentSchema, v1ReminderSchema, v1CreateCycleSchema, v1CreateLabelSchema, v1CreateMilestoneSchema, v1CreateReleaseSchema, v1PlanningParamsSchema, v1UpdateReleaseFields, v1CreateTaskSchema, v1GitlabIssueSchema, v1GitlabQuerySchema, v1ProjectParamsSchema, v1TaskQuerySchema, v1TaskRefParamsSchema, v1UpdateTaskSchema, v1CreateTodoSchema, v1TodoParamsSchema, v1TodoQuerySchema, v1UpdateTodoSchema, v1CreateRiskSchema, v1UpdateRiskFields, v1RegisterParamsSchema, v1CreateDecisionSchema, v1UpdateDecisionFields, v1RequestApprovalSchema, v1DecideApprovalSchema } from '#shared/schemas/v1'
import type { Db } from '../db'
import type { ApiAuth } from '../services/tokens'
import { recordAgentCall } from '../services/agents'
import * as ops from './operations'

const PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05']

const INSTRUCTIONS = `Balise is the project management tool of this workspace.
Tasks are referenced as KEY-123, where KEY is the project key. Use search_tasks to find work, get_task to read a task with its comments,
update_task to change status, assignee or labels, and comment_task to report progress.
An agent works for the person given by whoami owner, and takes that person's tasks without force.
To work on a task, call start_task. When it returns a branch, run git fetch and switch to that branch, commit and push there: the draft merge request is already open.
Then call submit_task with what you did, the files you touched, what is left and the pitfalls: it becomes the handoff the next session starts from. Never merge: a person reviews the merge request.
Save tokens: get_task_context reads a task with all it needs in one call; search_tasks takes fields and returns next for paging; writes answer with the compact task.
Results leave out empty fields: a missing field is null or empty.
Split a task into subtasks with create_task and parent (one level only). Record blocking tasks with update_task blockedBy. Assignees are member emails, or "me" for the token owner. A task with repeat (daily, weekly, monthly) gets its next occurrence when done.
Epics (list_epics, get_epic) group tasks of a project under one goal, and can nest; put a task in an epic of its project with update_task epic.
Each project keeps a risk register (list_risks, create_risk, update_risk, risk_to_task) and a decision log (list_decisions, create_decision, update_decision).
A task waiting for approval (list_approvals) cannot be done; ask with request_approval, decide with decide_approval, see your queue with my_pending_approvals.
Personal to-dos (list_todos, add_todo, update_todo) are the token owner's private checklist outside projects.`

type Tool = {
  description: string
  input: z.ZodObject
  /** Least agent access that may call the tool; read tools only need the read scope. */
  access: AgentAccess
  run: (db: Db, auth: ApiAuth, args: never) => Promise<unknown>
}

const none = z.object({})

/** Writes answer with the compact task: get_task reads the rest when needed. */
async function brief(task: Promise<unknown>) {
  return v1Task.parse(await task)
}

const quoted = /[,;"\r\n]|^\s|\s$/

type TaskPage = Awaited<ReturnType<typeof ops.listTasks>>

/** Once joined by ;, a list item holding , ; or quotes could not be told apart: such a page stays JSON. */
function tabular({ tasks }: TaskPage) {
  return tasks.every(task => Object.values(task).every(value => !Array.isArray(value) || value.every(item => !quoted.test(item))))
}

function cell(value: unknown) {
  if (Array.isArray(value)) {
    return value.join(';')
  }
  const text = value === null || value === undefined ? '' : String(value)
  return quoted.test(text) ? JSON.stringify(text) : text
}

/** Long lists as a header and one line per task: the field names are not repeated on every task. */
function taskTable({ tasks, next }: TaskPage, fields?: string[]) {
  const columns = v1Task.keyof().options.filter(key => key === 'ref' || !fields || fields.includes(key))
  const rows = tasks.map(task => columns.map(key => cell(task[key])).join(','))
  return [columns.join(','), ...rows, ...(next ? [`next: ${next}`] : [])].join('\n')
}

const tools: Record<string, Tool> = {
  whoami: {
    description: 'Workspace, user, role and scopes of the current token.',
    input: none,
    access: 'read',
    run: (db, a) => ops.me(db, a)
  },
  list_projects: {
    description: 'Active projects of the workspace, with their keys, lead, progress, overdue tasks, health and next due milestone or release. A general project has no cycles, GitLab or releases.',
    input: none,
    access: 'read',
    run: (db, a) => ops.listProjects(db, a)
  },
  list_members: {
    description: 'Members of the workspace, with their emails and roles.',
    input: none,
    access: 'read',
    run: (db, a) => ops.listMembers(db, a)
  },
  list_labels: {
    description: 'Labels available in the workspace.',
    input: none,
    access: 'read',
    run: (db, a) => ops.listLabels(db, a)
  },
  search_tasks: {
    description: 'Search tasks by project, status, assignee, label or title text. Returns compact tasks without description, and next: pass it as cursor for the following page. Ask only the fields you need.',
    input: v1TaskQuerySchema.extend({
      status: z.array(z.enum(taskStatuses)).optional().describe('Keep tasks in one of these statuses'),
      fields: z.array(v1Task.keyof()).optional().describe('Keep only these fields of each task; ref is always kept'),
      format: z.enum(['json', 'table']).default('json').describe('table: a header line of field names, then one comma separated line per task and a last next line. Not CSV: lists are joined by ;, a value holding , ; " or a line break is a JSON string, escaped with backslashes. A page whose list item holds , ; or " comes back as JSON')
    }),
    access: 'read',
    run: async (db, a, { format, ...query }: z.output<typeof v1TaskQuerySchema> & { format: 'json' | 'table' }) => {
      const page = await ops.listTasks(db, a, query)
      return format === 'table' && tabular(page) ? taskTable(page, query.fields) : page
    }
  },
  get_task: {
    description: 'A task with its description and latest comments (commentCount tells how many there are).',
    input: v1TaskDetailQuerySchema.extend(v1TaskRefParamsSchema.shape),
    access: 'read',
    run: (db, a, { ref, ...query }: z.output<typeof v1TaskDetailQuerySchema> & { ref: string }) => ops.getTask(db, a, ref, query)
  },
  get_task_context: {
    description: 'Everything needed to work on a task, in one call: the latest handoff first, the task, its parent, blockers, epic, branch, merge request, the comments since the handoff and the label names you may use. Prefer it to several reads.',
    input: v1TaskRefParamsSchema,
    access: 'read',
    run: (db, a, { ref }: { ref: string }) => ops.getTaskContext(db, a, ref)
  },
  list_my_merge_requests: {
    description: 'Open GitLab merge requests waiting on the user: to review, assigned, or written by them, with pipeline and merge status.',
    input: none,
    access: 'read',
    run: (db, a) => ops.listMyMergeRequests(db, a)
  },
  list_gitlab: {
    description: 'Recent GitLab issues, merge requests, pipelines, tags and releases of a project, with the task each one mentions.',
    input: v1GitlabQuerySchema.extend(v1ProjectParamsSchema.shape),
    access: 'read',
    run: (db, a, { key, ...query }: z.output<typeof v1GitlabQuerySchema> & { key: string }) => ops.listProjectGitlab(db, a, key, query)
  },
  get_roadmap: {
    description: 'Milestones, cycles and releases of a project, with how many of their tasks are done.',
    input: v1ProjectParamsSchema,
    access: 'read',
    run: (db, a, { key }: { key: string }) => ops.getRoadmap(db, a, key)
  },
  create_milestone: {
    description: 'Create a milestone in a project.',
    input: v1CreateMilestoneSchema.extend(v1ProjectParamsSchema.shape),
    access: 'manage',
    run: (db, a, { key, ...input }: z.output<typeof v1CreateMilestoneSchema> & { key: string }) => ops.createMilestone(db, a, key, input)
  },
  create_cycle: {
    description: 'Create a cycle (time-boxed iteration) in a project.',
    input: v1CreateCycleSchema.safeExtend(v1ProjectParamsSchema.shape),
    access: 'manage',
    run: (db, a, { key, ...input }: z.output<typeof v1CreateCycleSchema> & { key: string }) => ops.createCycle(db, a, key, input)
  },
  create_release: {
    description: 'Plan a release in a project. Attach tasks with update_task releases.',
    input: v1CreateReleaseSchema.extend(v1ProjectParamsSchema.shape),
    access: 'manage',
    run: (db, a, { key, ...input }: z.output<typeof v1CreateReleaseSchema> & { key: string }) => ops.createRelease(db, a, key, input)
  },
  update_release: {
    description: 'Update a release, or mark it released with released: true.',
    input: v1UpdateReleaseFields.extend(v1PlanningParamsSchema.shape),
    access: 'manage',
    run: (db, a, { key, name, ...input }: z.output<typeof v1UpdateReleaseFields> & { key: string, name: string }) => ops.updateRelease(db, a, key, name, input)
  },
  get_release_notes: {
    description: 'Release notes of a release: the saved ones and a Markdown draft from its finished tasks, grouped by label. Reword the draft for the audience, then save it with update_release notes.',
    input: v1ReleaseNotesQuerySchema.extend({ refs: z.boolean().default(true) }).extend(v1PlanningParamsSchema.shape),
    access: 'read',
    run: (db, a, { key, name, ...options }: { key: string, name: string, locale: 'en' | 'fr', refs: boolean }) => ops.getReleaseNotes(db, a, key, name, options)
  },
  publish_gitlab_release: {
    description: 'Publish a release in GitLab, for an admin of a project synced two-way: creates the tag named after the release from the default branch if missing, and the GitLab release, then marks it released. Ask the user to confirm first: a published GitLab release is public to the project.',
    input: v1PlanningParamsSchema,
    access: 'manage',
    run: (db, a, { key, name }: { key: string, name: string }) => ops.publishGitlabRelease(db, useGitlabClient(), a, key, name)
  },
  list_epics: {
    description: 'Epics of a project: goals grouping its tasks, possibly nested, with how many of their tasks are done.',
    input: v1ProjectParamsSchema,
    access: 'read',
    run: (db, a, { key }: { key: string }) => ops.listEpics(db, a, key)
  },
  get_epic: {
    description: 'An epic with its description, sub-epics and tasks.',
    input: v1EpicParamsSchema,
    access: 'read',
    run: (db, a, { key, epic }: { key: string, epic: string }) => ops.getEpic(db, a, key, epic)
  },
  create_epic: {
    description: 'Create an epic in a project. Put tasks of the project in it with update_task epic.',
    input: v1CreateEpicSchema.extend(v1ProjectParamsSchema.shape),
    access: 'manage',
    run: (db, a, { key, ...args }: z.output<typeof v1CreateEpicSchema> & { key: string }) => ops.createEpic(db, a, key, args)
  },
  update_epic: {
    description: 'Update an epic: title, description, status, parent epic or labels.',
    input: v1UpdateEpicFields.extend(v1EpicParamsSchema.shape),
    access: 'manage',
    run: (db, a, { key, epic, ...args }: z.output<typeof v1UpdateEpicFields> & { key: string, epic: string }) => ops.updateEpic(db, a, key, epic, args)
  },
  list_risks: {
    description: 'Risk register of a project: probability, impact, criticality, status, owner, mitigation and its task.',
    input: v1ProjectParamsSchema,
    access: 'read',
    run: (db, a, { key }: { key: string }) => ops.listRisks(db, a, key)
  },
  create_risk: {
    description: 'Add a risk to the register of a project.',
    input: v1CreateRiskSchema.extend(v1ProjectParamsSchema.shape),
    access: 'manage',
    run: (db, a, { key, ...args }: z.output<typeof v1CreateRiskSchema> & { key: string }) => ops.createRisk(db, a, key, args)
  },
  update_risk: {
    description: 'Update a risk by id. Only the given fields change.',
    input: v1UpdateRiskFields.extend(v1RegisterParamsSchema.shape),
    access: 'manage',
    run: (db, a, { key, id, ...args }: z.output<typeof v1UpdateRiskFields> & { key: string, id: string }) => ops.updateRisk(db, a, key, id, args)
  },
  risk_to_task: {
    description: 'Turn the mitigation of a risk into a task assigned to the risk owner and linked to the risk.',
    input: v1RegisterParamsSchema,
    access: 'manage',
    run: (db, a, { key, id }: { key: string, id: string }) => ops.riskToTask(db, a, key, id)
  },
  list_decisions: {
    description: 'Decision log of a project, most recent first: context, decision, who decided, status and linked tasks.',
    input: v1ProjectParamsSchema,
    access: 'read',
    run: (db, a, { key }: { key: string }) => ops.listDecisions(db, a, key)
  },
  create_decision: {
    description: 'Record a decision in a project.',
    input: v1CreateDecisionSchema.extend(v1ProjectParamsSchema.shape),
    access: 'manage',
    run: (db, a, { key, ...args }: z.output<typeof v1CreateDecisionSchema> & { key: string }) => ops.createDecision(db, a, key, args)
  },
  update_decision: {
    description: 'Update a decision by id, or mark it replaced with supersededBy. Only the given fields change; tasks replaces all linked tasks.',
    input: v1UpdateDecisionFields.extend(v1RegisterParamsSchema.shape),
    access: 'manage',
    run: (db, a, { key, id, ...args }: z.output<typeof v1UpdateDecisionFields> & { key: string, id: string }) => ops.updateDecision(db, a, key, id, args)
  },
  create_task: {
    description: 'Create a task in a project. Labels must already exist. quick takes one line such as "Fix the login tomorrow @paul #bug !p1" instead of the separate fields.',
    input: v1CreateTaskSchema,
    access: 'contribute',
    run: (db, a, args: z.output<typeof v1CreateTaskSchema>) => brief(ops.createTask(db, a, args))
  },
  update_task: {
    description: 'Update a task. Only the given fields change; labels replaces all labels.',
    input: v1UpdateTaskSchema.extend(v1TaskRefParamsSchema.shape),
    access: 'contribute',
    run: (db, a, { ref, ...args }: z.output<typeof v1UpdateTaskSchema> & { ref: string }) => brief(ops.updateTask(db, a, ref, args))
  },
  delete_task: {
    description: 'Delete a task for good, with its comments. Prefer status canceled unless the user asks to delete it.',
    input: v1TaskRefParamsSchema,
    access: 'manage',
    run: async (db, a, args: { ref: string }) => {
      await ops.deleteTask(db, a, args.ref)
      return { deleted: args.ref }
    }
  },
  link_tasks: {
    description: 'Relate two tasks, in any project of the workspace, without blocking either. Use update_task blockedBy for a blocking dependency.',
    input: v1TaskLinkSchema.extend(v1TaskRefParamsSchema.shape),
    access: 'contribute',
    run: (db, a, { ref, task }: { ref: string, task: string }) => brief(ops.relateTask(db, a, ref, task))
  },
  unlink_tasks: {
    description: 'Remove the relation, or the duplicate mark, between two tasks. A task closed as duplicate stays canceled.',
    input: v1RelatedParamsSchema,
    access: 'contribute',
    run: (db, a, { ref, other }: { ref: string, other: string }) => brief(ops.unrelateTask(db, a, ref, other))
  },
  mark_duplicate: {
    description: 'Mark a task as a duplicate of an original task: it is canceled, gets a comment pointing to the original, and the original lists it.',
    input: v1TaskLinkSchema.extend(v1TaskRefParamsSchema.shape),
    access: 'contribute',
    run: (db, a, { ref, task }: { ref: string, task: string }) => brief(ops.markDuplicate(db, a, ref, task))
  },
  start_task: {
    description: 'Start working on a task: assigns it to you, moves it to in progress and, in a project synced two-way with GitLab, opens a branch and a draft merge request (or returns the open one). Returns the latest handoff, the task with its description, the comments since the handoff and the branch to use.',
    input: v1StartTaskSchema.extend(v1TaskRefParamsSchema.shape),
    access: 'contribute',
    run: (db, a, { ref, ...input }: z.output<typeof v1StartTaskSchema> & { ref: string }) => ops.startTask(db, useGitlabClient(), a, ref, input)
  },
  submit_task: {
    description: 'Hand a task you worked on back for review: moves it to in review, saves your report as the handoff of the task, posts it as a comment with the merge request, and notifies the person responsible for you. Short lines only. Never merge: a person reviews and merges.',
    input: v1SubmitTaskSchema.extend(v1TaskRefParamsSchema.shape),
    access: 'contribute',
    run: (db, a, { ref, ...input }: z.output<typeof v1SubmitTaskSchema> & { ref: string }) => brief(ops.submitTask(db, a, ref, input))
  },
  comment_task: {
    description: 'Add a Markdown comment to a task, for example to report progress.',
    input: v1CommentSchema.extend(v1TaskRefParamsSchema.shape),
    access: 'contribute',
    run: (db, a, args: { ref: string, body: string }) => ops.addComment(db, a, args.ref, args.body)
  },
  list_approvals: {
    description: 'Approval requests of a task, latest first, with each approver\'s decision.',
    input: v1TaskRefParamsSchema,
    access: 'read',
    run: (db, a, { ref }: { ref: string }) => ops.listTaskApprovals(db, a, ref)
  },
  my_pending_approvals: {
    description: 'Tasks waiting for the token owner\'s approval.',
    input: none,
    access: 'read',
    run: (db, a) => ops.listPendingApprovals(db, a)
  },
  request_approval: {
    description: 'Ask members or guests of the project to approve a task. It cannot be done until approved.',
    input: v1RequestApprovalSchema.extend(v1TaskRefParamsSchema.shape),
    access: 'contribute',
    run: (db, a, { ref, ...args }: z.output<typeof v1RequestApprovalSchema> & { ref: string }) => ops.requestTaskApproval(db, a, ref, args)
  },
  decide_approval: {
    description: 'Approve or reject the pending approval of a task, as one of its approvers. Rejecting needs a comment.',
    input: v1DecideApprovalSchema.extend(v1TaskRefParamsSchema.shape),
    access: 'contribute',
    run: (db, a, { ref, ...args }: z.output<typeof v1DecideApprovalSchema> & { ref: string }) => ops.decideTaskApproval(db, a, ref, args)
  },
  remind_task: {
    description: 'Remind the token owner about a task at a given time. The reminder shows up in Balise notifications.',
    input: v1ReminderSchema.extend(v1TaskRefParamsSchema.shape),
    access: 'contribute',
    run: (db, a, args: { ref: string, at: string }) => ops.remindTask(db, a, args.ref, args.at)
  },
  create_gitlab_issue: {
    description: 'Create a GitLab issue from a task and keep both in sync (title, description, open or closed, due date, assignee, labels, priority, milestone). The project must be synced two-way.',
    input: v1TaskRefParamsSchema,
    access: 'contribute',
    run: (db, a, { ref }: { ref: string }) => ops.createGitlabIssue(db, useGitlabClient(), a, ref)
  },
  link_gitlab_issue: {
    description: 'Link a task to an existing GitLab issue of its project. The task takes the issue fields, then both stay in sync.',
    input: v1GitlabIssueSchema.extend(v1TaskRefParamsSchema.shape),
    access: 'contribute',
    run: (db, a, { ref, iid }: { ref: string, iid: number }) => ops.linkGitlabIssue(db, useGitlabClient(), a, ref, iid)
  },
  create_gitlab_merge_request: {
    description: 'Create a branch and a draft merge request in GitLab for a task, from the default branch. The merge request closes the linked issue when merged. The project must be synced two-way.',
    input: v1TaskRefParamsSchema,
    access: 'contribute',
    run: (db, a, { ref }: { ref: string }) => ops.createGitlabMergeRequest(db, useGitlabClient(), a, ref)
  },
  import_gitlab_issue: {
    description: 'Create a task from a GitLab issue of a project synced two-way, and keep both in sync.',
    input: v1GitlabIssueSchema.extend(v1ProjectParamsSchema.shape),
    access: 'contribute',
    run: (db, a, { key, iid }: { key: string, iid: number }) => ops.importGitlabIssue(db, useGitlabClient(), a, key, iid)
  },
  list_todos: {
    description: 'Personal to-dos of the token owner, outside projects: open ones by due date, or recently done ones with done: true.',
    input: v1TodoQuerySchema.extend({ done: z.boolean().default(false) }),
    access: 'read',
    run: (db, a, args: { done: boolean }) => ops.listTodos(db, a, args.done)
  },
  add_todo: {
    description: 'Add a personal to-do for the token owner, outside projects. Only they can see it.',
    input: v1CreateTodoSchema,
    access: 'contribute',
    run: (db, a, args: z.output<typeof v1CreateTodoSchema>) => ops.createTodo(db, a, args)
  },
  update_todo: {
    description: 'Update a personal to-do, or check it with done: true.',
    input: v1UpdateTodoSchema.extend(v1TodoParamsSchema.shape),
    access: 'contribute',
    run: (db, a, { id, ...args }: z.output<typeof v1UpdateTodoSchema> & { id: string }) => ops.updateTodo(db, a, id, args)
  },
  create_label: {
    description: 'Create a label in the workspace.',
    input: v1CreateLabelSchema,
    access: 'manage',
    run: (db, a, args: z.output<typeof v1CreateLabelSchema>) => ops.createLabel(db, a, args)
  }
}

const requestSchema = z.object({
  jsonrpc: z.literal('2.0'),
  id: z.union([z.string(), z.number()]).optional(),
  method: z.string(),
  params: z.record(z.string(), z.unknown()).optional()
})

/** Ready-made requests, offered by Claude Code as /mcp__balise__<name>. */
const prompts: Record<string, { description: string, arguments: { name: string, description: string, required: boolean }[], text: (args: Record<string, string>) => string }> = {
  work_on_task: {
    description: 'Work on a Balise task from start to review: take it, code on its branch, hand it back',
    arguments: [{ name: 'ref', description: 'Task reference, e.g. WEB-12', required: true }],
    text: ({ ref }) => `Work on the Balise task ${ref}.
1. Call start_task with ref ${ref}. If it says someone else holds the task, stop and ask me before using force.
2. Start from the handoff it returns, if any, then read the description, comments, subtasks and blockers. Ask me if the goal is unclear.
3. If it returns a branch, run git fetch and switch to that branch. Otherwise create a local branch named after ${ref}.
4. Implement the task, run the tests, commit and push. Post a short comment_task if you hit something worth knowing.
5. Call submit_task with what you did (done), the files you touched (files), what is left (remaining) and the pitfalls met (risks). Never merge the merge request.`
  },
  next_task: {
    description: 'Pick the next Balise task to work on and propose it',
    arguments: [{ name: 'project', description: 'Project key, e.g. WEB (optional)', required: false }],
    text: ({ project }) => `Find my next Balise task${project ? ` in project ${project}` : ''}.
Call search_tasks with status todo and fields title, priority, due, assignee, blockedBy${project ? ` and project ${project}` : ''}. Prefer tasks assigned to me or to the person I work for (whoami owner), then unassigned ones; skip blocked tasks; order by priority then due date.
Propose the best one with one line on why, and wait for my go before starting it with start_task.`
  }
}

const promptSchema = z.object({
  name: z.string(),
  arguments: z.record(z.string(), z.string()).default({})
})

const callSchema = z.object({
  name: z.string(),
  arguments: z.record(z.string(), z.unknown()).default({})
})

/** Reads a client attaches without a tool call, such as @balise:balise://task/WEB-12 in Claude Code. */
const resourceTemplates = [
  { uriTemplate: 'balise://task/{ref}', name: 'task', description: 'A task with all it needs to work on it, as get_task_context returns it', mimeType: 'application/json' },
  { uriTemplate: 'balise://project/{key}', name: 'project', description: 'A project with its milestones, cycles and releases', mimeType: 'application/json' }
]

const readSchema = z.object({
  uri: z.string().max(500)
})

type JsonRpcId = string | number | null

function result(id: JsonRpcId, value: unknown) {
  return { jsonrpc: '2.0' as const, id, result: value }
}

function failure(id: JsonRpcId, code: number, message: string) {
  return { jsonrpc: '2.0' as const, id, error: { code, message } }
}

/** Empty values are left out of tool results: an absent field reads as empty, for fewer tokens. */
function compactJson(value: unknown) {
  return JSON.stringify(value, (_key, item) => item === null || item === '' || (Array.isArray(item) && !item.length) ? undefined : item)
}

function toolText(value: unknown) {
  return { content: [{ type: 'text', text: value === undefined ? 'OK' : typeof value === 'string' ? value : compactJson(value) }] }
}

function toolError(message: string) {
  return { content: [{ type: 'text', text: message }], isError: true }
}

function errorMessage(error: unknown) {
  if (error instanceof z.ZodError) {
    return `Invalid arguments: ${z.prettifyError(error)}`
  }
  const { status, message } = error as { status?: number, message?: string }
  return status && status < 500 && message ? message : 'Internal error'
}

async function callTool(db: Db, auth: ApiAuth, call: z.output<typeof callSchema>) {
  const tool = Object.hasOwn(tools, call.name) ? tools[call.name] : undefined
  if (!tool) {
    return toolError(`Unknown tool ${call.name}`)
  }
  const readOnly = tool.access === 'read'
  if (!auth.scopes.includes(readOnly ? 'read' : 'write')) {
    return toolError(`This token lacks the ${readOnly ? 'read' : 'write'} scope`)
  }
  if (!allowed(auth, tool)) {
    return toolError(`This agent may not call ${call.name}: its owner can give it ${tool.access} access in Balise`)
  }
  try {
    const args = tool.input.parse(call.arguments)
    return toolText(await tool.run(db, auth, args as never))
  } catch (error) {
    return toolError(errorMessage(error))
  }
}

async function callAndCount(db: Db, auth: ApiAuth, call: z.output<typeof callSchema>) {
  const answer = await callTool(db, auth, call)
  if (auth.agent) {
    await recordAgentCall(db, auth.workspaceId, auth.userId, { bytes: answer.content[0]!.text.length, error: 'isError' in answer })
  }
  return answer
}

function requireReadScope(auth: ApiAuth) {
  if (!auth.scopes.includes('read')) {
    throw createError({ status: 403, message: 'This token lacks the read scope' })
  }
}

/** Projects and the open tasks assigned to the token owner, offered for mention. */
async function listResources(db: Db, auth: ApiAuth) {
  requireReadScope(auth)
  const [projects, { tasks }] = await Promise.all([
    ops.listProjects(db, auth),
    ops.listTasks(db, auth, { assignee: 'me', status: ['todo', 'in_progress', 'in_review'], limit: 50, fields: ['title'] })
  ])
  return [
    ...projects.map(project => ({ uri: `balise://project/${project.key}`, name: project.key, title: project.name, mimeType: 'application/json' })),
    ...tasks.map(task => ({ uri: `balise://task/${task.ref}`, name: task.ref, title: task.title, mimeType: 'application/json' }))
  ]
}

async function readResource(db: Db, auth: ApiAuth, uri: string) {
  requireReadScope(auth)
  const [, kind, id] = /^balise:\/\/(task|project)\/([^/]+)$/.exec(uri) ?? []
  if (kind === 'task') {
    return ops.getTaskContext(db, auth, taskRefSchema.parse(id))
  }
  if (kind === 'project') {
    return ops.getProjectOverview(db, auth, projectKeySchema.parse(id))
  }
  throw createError({ status: 404, message: `Unknown resource ${uri}` })
}

/** Resource errors are JSON-RPC errors; -32002 is the MCP code for a resource not found. */
function resourceFailure(id: JsonRpcId, error: unknown) {
  const { status } = error as { status?: number }
  const code = status === 404 ? -32002 : error instanceof z.ZodError || (status && status < 500) ? -32602 : -32603
  return failure(id, code, errorMessage(error))
}

async function readAndCount(db: Db, auth: ApiAuth, id: JsonRpcId, uri: string) {
  const answer = await readResource(db, auth, uri).then(
    value => result(id, { contents: [{ uri, mimeType: 'application/json', text: compactJson(value) }] }),
    error => resourceFailure(id, error)
  )
  if (auth.agent) {
    await recordAgentCall(db, auth.workspaceId, auth.userId, { bytes: JSON.stringify(answer).length, error: 'error' in answer })
  }
  return answer
}

const accessRank: Record<AgentAccess, number> = { read: 0, contribute: 1, manage: 2 }

function allowed(auth: ApiAuth, tool: Tool) {
  return !auth.agent || accessRank[auth.agent] >= accessRank[tool.access]
}

/** An agent only sees the tools it may call, which also keeps the list short. */
export function listTools(auth: ApiAuth) {
  return Object.entries(tools).filter(([, tool]) => allowed(auth, tool)).map(([name, tool]) => ({
    name,
    description: tool.description,
    inputSchema: z.toJSONSchema(tool.input, { io: 'input', unrepresentable: 'any' }),
    annotations: { readOnlyHint: tool.access === 'read' }
  }))
}

export async function handleMcpMessage(db: Db, auth: ApiAuth, message: unknown) {
  const parsed = requestSchema.safeParse(message)
  if (!parsed.success) {
    return failure(null, -32600, 'Invalid request')
  }
  const { id, method, params } = parsed.data
  if (id === undefined) {
    return null
  }
  switch (method) {
    case 'initialize': {
      const requested = String(params?.protocolVersion ?? '')
      return result(id, {
        protocolVersion: PROTOCOL_VERSIONS.includes(requested) ? requested : PROTOCOL_VERSIONS[0],
        capabilities: { tools: {}, prompts: {}, resources: {} },
        serverInfo: { name: 'balise', version: '1.0.0' },
        instructions: INSTRUCTIONS
      })
    }
    case 'ping':
      return result(id, {})
    case 'prompts/list':
      return result(id, { prompts: Object.entries(prompts).map(([name, prompt]) => ({ name, description: prompt.description, arguments: prompt.arguments })) })
    case 'prompts/get': {
      const get = promptSchema.safeParse(params)
      const prompt = get.success && Object.hasOwn(prompts, get.data.name) ? prompts[get.data.name] : undefined
      if (!get.success || !prompt) {
        return failure(id, -32602, 'Unknown prompt')
      }
      const missing = prompt.arguments.find(argument => argument.required && !get.data.arguments[argument.name])
      if (missing) {
        return failure(id, -32602, `Missing argument ${missing.name}`)
      }
      return result(id, { description: prompt.description, messages: [{ role: 'user', content: { type: 'text', text: prompt.text(get.data.arguments) } }] })
    }
    case 'resources/templates/list':
      return result(id, { resourceTemplates })
    case 'resources/list':
      return listResources(db, auth).then(resources => result(id, { resources }), error => resourceFailure(id, error))
    case 'resources/read': {
      const read = readSchema.safeParse(params)
      return read.success ? readAndCount(db, auth, id, read.data.uri) : failure(id, -32602, 'Invalid params')
    }
    case 'tools/list':
      return result(id, { tools: listTools(auth) })
    case 'tools/call': {
      const call = callSchema.safeParse(params)
      return call.success ? result(id, await callAndCount(db, auth, call.data)) : failure(id, -32602, 'Invalid params')
    }
    default:
      return failure(id, -32601, `Method not found: ${method}`)
  }
}
