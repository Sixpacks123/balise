import * as z from 'zod'
import {
  v1StartTaskSchema, v1StartedTask, v1SubmitTaskSchema, v1TaskContext, v1TaskDetailQuerySchema,
  v1TaskLinkSchema, v1ReleaseNotes, v1ReleaseNotesQuerySchema, v1CreateEpicSchema, v1Epic, v1EpicDetail, v1UpdateEpicSchema, v1CommentSchema, v1Comment, v1CreateCycleSchema, v1CreateLabelSchema, v1CreateMilestoneSchema, v1CreateReleaseSchema, v1Cycle, v1Milestone, v1Release, v1Roadmap, v1UpdateMilestoneSchema, v1UpdateReleaseSchema, v1GitlabIssue, v1GitlabIssueSchema, v1GitlabMergeRequest, v1GitlabItem, v1MyMergeRequest, v1GitlabQuerySchema, v1CreateProjectSchema, v1CreateTaskSchema, v1Error, v1Label, v1Me, v1Member,
  v1Project, v1ProjectSummary, v1CreateWebhookSchema, v1UpdateWebhookSchema, v1Webhook, v1WebhookCreated, v1WebhookDelivery, v1WebhookPayloads, v1Reminder, v1Risk, v1CreateRiskSchema, v1UpdateRiskSchema, v1Decision, v1CreateDecisionSchema, v1UpdateDecisionSchema, v1ReminderSchema, v1Task, v1TaskDetail, v1TaskQuerySchema, v1UpdateTaskSchema, v1CreateTodoSchema, v1Todo, v1TodoQuerySchema, v1UpdateTodoSchema, v1Approval, v1PendingApproval, v1RequestApprovalSchema, v1DecideApprovalSchema,
  v1LogTimeSchema, v1StartTimerSchema, v1TimeEntry, v1TimeEntryQuerySchema, v1Timer
} from '#shared/schemas/v1'

type Operation = {
  method: 'get' | 'post' | 'put' | 'patch' | 'delete'
  path: string
  summary: string
  query?: z.ZodObject
  body?: z.ZodType
  response?: z.ZodType
  status?: number
}

const pathParameters = {
  ref: { name: 'ref', in: 'path', required: true, description: 'Task reference, e.g. BAL-12', schema: { type: 'string' } },
  other: { name: 'other', in: 'path', required: true, description: 'Reference of the other task', schema: { type: 'string' } },
  key: { name: 'key', in: 'path', required: true, description: 'Project key, e.g. BAL', schema: { type: 'string' } },
  id: { name: 'id', in: 'path', required: true, description: 'Id of the to-do or webhook', schema: { type: 'string', format: 'uuid' } },
  name: { name: 'name', in: 'path', required: true, description: 'Milestone or release name', schema: { type: 'string' } },
  epic: { name: 'epic', in: 'path', required: true, description: 'Epic id or title', schema: { type: 'string' } }
}

export const operations: Operation[] = [
  { method: 'get', path: '/me', summary: 'Workspace, user, role and scopes of the token', response: v1Me },
  { method: 'get', path: '/members', summary: 'Members of the workspace', response: z.array(v1Member) },
  { method: 'get', path: '/projects', summary: 'Active projects, with their lead, progress, overdue tasks, health and next due milestone or release', response: z.array(v1ProjectSummary) },
  { method: 'post', path: '/projects', summary: 'Create a project (admin)', body: v1CreateProjectSchema, response: v1Project, status: 201 },
  { method: 'get', path: '/merge-requests', summary: 'Open GitLab merge requests the user reviews, is assigned or wrote, in the linked projects (needs a GitLab account linked in the profile)', response: z.array(v1MyMergeRequest) },
  { method: 'get', path: '/projects/{key}/gitlab', summary: 'GitLab issues, merge requests, pipelines, tags and releases of a project, most recent first', query: v1GitlabQuerySchema, response: z.array(v1GitlabItem) },
  { method: 'post', path: '/projects/{key}/gitlab-import', summary: 'Create a task from a GitLab issue and keep both in sync (project synced two-way)', body: v1GitlabIssueSchema, response: v1TaskDetail, status: 201 },
  { method: 'get', path: '/projects/{key}/roadmap', summary: 'Milestones, cycles and releases of a project, with task progress', response: v1Roadmap },
  { method: 'post', path: '/projects/{key}/milestones', summary: 'Create a milestone', body: v1CreateMilestoneSchema, response: v1Milestone, status: 201 },
  { method: 'patch', path: '/projects/{key}/milestones/{name}', summary: 'Update or close a milestone', body: v1UpdateMilestoneSchema, response: v1Milestone },
  { method: 'post', path: '/projects/{key}/cycles', summary: 'Create a cycle', body: v1CreateCycleSchema, response: v1Cycle, status: 201 },
  { method: 'post', path: '/projects/{key}/releases', summary: 'Create a planned release', body: v1CreateReleaseSchema, response: v1Release, status: 201 },
  { method: 'patch', path: '/projects/{key}/releases/{name}', summary: 'Update a release, or mark it released', body: v1UpdateReleaseSchema, response: v1Release },
  { method: 'get', path: '/projects/{key}/releases/{name}/notes', summary: 'Release notes: the saved ones and a Markdown draft from the finished tasks, grouped by label', query: v1ReleaseNotesQuerySchema, response: v1ReleaseNotes },
  { method: 'post', path: '/projects/{key}/releases/{name}/gitlab', summary: 'Publish the release in GitLab: creates the tag from the default branch if missing and the GitLab release, then marks it released (admin, project synced two-way)', response: v1Release },
  { method: 'get', path: '/projects/{key}/epics', summary: 'Epics of a project, with task progress', response: z.array(v1Epic) },
  { method: 'post', path: '/projects/{key}/epics', summary: 'Create an epic, a goal grouping tasks of the project', body: v1CreateEpicSchema, response: v1EpicDetail, status: 201 },
  { method: 'get', path: '/projects/{key}/epics/{epic}', summary: 'An epic with its description, sub-epics and tasks', response: v1EpicDetail },
  { method: 'patch', path: '/projects/{key}/epics/{epic}', summary: 'Update an epic. Only the given fields change.', body: v1UpdateEpicSchema, response: v1EpicDetail },
  { method: 'get', path: '/projects/{key}/risks', summary: 'Risk register of a project, with the criticality of each risk', response: z.array(v1Risk) },
  { method: 'post', path: '/projects/{key}/risks', summary: 'Add a risk to the register', body: v1CreateRiskSchema, response: v1Risk, status: 201 },
  { method: 'patch', path: '/projects/{key}/risks/{id}', summary: 'Update a risk. Only the given fields change.', body: v1UpdateRiskSchema, response: v1Risk },
  { method: 'post', path: '/projects/{key}/risks/{id}/task', summary: 'Turn the mitigation of a risk into a task assigned to its owner, linked to the risk', response: v1Risk, status: 201 },
  { method: 'get', path: '/projects/{key}/decisions', summary: 'Decision log of a project, most recent first', response: z.array(v1Decision) },
  { method: 'post', path: '/projects/{key}/decisions', summary: 'Record a decision', body: v1CreateDecisionSchema, response: v1Decision, status: 201 },
  { method: 'patch', path: '/projects/{key}/decisions/{id}', summary: 'Update a decision, or mark it replaced with supersededBy', body: v1UpdateDecisionSchema, response: v1Decision },
  { method: 'get', path: '/labels', summary: 'Labels of the workspace', response: z.array(v1Label) },
  { method: 'post', path: '/labels', summary: 'Create a label', body: v1CreateLabelSchema, response: v1Label, status: 201 },
  { method: 'get', path: '/tasks', summary: 'Search tasks. When more tasks match, the X-Next-Cursor header gives the cursor of the next page.', query: v1TaskQuerySchema, response: z.array(v1Task) },
  { method: 'post', path: '/tasks', summary: 'Create a task', body: v1CreateTaskSchema, response: v1TaskDetail, status: 201 },
  { method: 'get', path: '/tasks/{ref}', summary: 'A task with its description and latest comments', query: v1TaskDetailQuerySchema, response: v1TaskDetail },
  { method: 'get', path: '/tasks/{ref}/context', summary: 'Everything needed to work on a task in one call: the latest handoff first, the task, its parent, blockers, epic, branch, merge request, the comments since the handoff and the usable labels', response: v1TaskContext },
  { method: 'patch', path: '/tasks/{ref}', summary: 'Update a task. Only the given fields change.', body: v1UpdateTaskSchema, response: v1TaskDetail },
  { method: 'delete', path: '/tasks/{ref}', summary: 'Delete a task', status: 204 },
  { method: 'post', path: '/tasks/{ref}/related', summary: 'Relate the task to another one, in any project of the workspace', body: v1TaskLinkSchema, response: v1TaskDetail },
  { method: 'delete', path: '/tasks/{ref}/related/{other}', summary: 'Remove the relation, or the duplicate mark, between two tasks', response: v1TaskDetail },
  { method: 'post', path: '/tasks/{ref}/duplicate-of', summary: 'Mark the task as a duplicate of another: it is canceled and commented, and the original lists it', body: v1TaskLinkSchema, response: v1TaskDetail },
  { method: 'post', path: '/tasks/{ref}/start', summary: 'Start working on the task: assigns it to the token owner, moves it to in progress and, in a project synced two-way, opens a branch and a draft merge request. Returns the latest handoff first. Refused if someone else holds it, unless force.', body: v1StartTaskSchema, response: v1StartedTask },
  { method: 'post', path: '/tasks/{ref}/submit', summary: 'Hand the task back for review: in review, report saved as the handoff of the task and posted as a comment with the merge request, owner of the agent notified', body: v1SubmitTaskSchema, response: v1TaskDetail },
  { method: 'get', path: '/tasks/{ref}/approvals', summary: 'Approval requests of a task, latest first, with each approver\'s decision', response: z.array(v1Approval) },
  { method: 'post', path: '/tasks/{ref}/approvals', summary: 'Ask members or guests of the project to approve the task. It cannot be done until approved.', body: v1RequestApprovalSchema, response: v1Approval, status: 201 },
  { method: 'post', path: '/tasks/{ref}/approvals/decision', summary: 'Approve or reject the pending approval of the task, as one of its approvers. Rejecting needs a comment.', body: v1DecideApprovalSchema, response: v1Approval },
  { method: 'get', path: '/approvals/pending', summary: 'Tasks waiting for the token owner\'s approval', response: z.array(v1PendingApproval) },
  { method: 'post', path: '/tasks/{ref}/comments', summary: 'Comment on a task', body: v1CommentSchema, response: v1Comment, status: 201 },
  { method: 'post', path: '/tasks/{ref}/gitlab-issue', summary: 'Create a GitLab issue from the task and keep both in sync (project synced two-way)', response: v1GitlabIssue, status: 201 },
  { method: 'put', path: '/tasks/{ref}/gitlab-issue', summary: 'Link the task to an existing GitLab issue; the task takes the issue fields', body: v1GitlabIssueSchema, response: v1GitlabIssue },
  { method: 'delete', path: '/tasks/{ref}/gitlab-issue', summary: 'Unlink the GitLab issue. The issue is left as it is.', status: 204 },
  { method: 'post', path: '/tasks/{ref}/gitlab-merge-request', summary: 'Create a branch and a draft merge request for the task, closing its GitLab issue when merged (project synced two-way)', response: v1GitlabMergeRequest, status: 201 },
  { method: 'post', path: '/tasks/{ref}/reminders', summary: 'Remind the token owner about a task', body: v1ReminderSchema, response: v1Reminder, status: 201 },
  { method: 'post', path: '/tasks/{ref}/time-entries', summary: 'Log time spent on a task by the token owner', body: v1LogTimeSchema, response: v1TimeEntry, status: 201 },
  { method: 'post', path: '/tasks/{ref}/timer', summary: 'Start the timer of the token owner on a task. A running timer is stopped into a time entry first.', body: v1StartTimerSchema, response: v1Timer },
  { method: 'get', path: '/timer', summary: 'Running timer of the token owner, or null', response: v1Timer.nullable() },
  { method: 'delete', path: '/timer', summary: 'Stop the running timer into a time entry, dated the day given at start. Null when the task is no longer accessible. Refused (409) after more than a day: cancel it and log the time by hand.', response: v1TimeEntry.nullable() },
  { method: 'post', path: '/timer/cancel', summary: 'Cancel the running timer, without a time entry', status: 204 },
  { method: 'get', path: '/time-entries', summary: 'Time entries of the visible projects, latest day first, by task, project, person and period', query: v1TimeEntryQuerySchema, response: z.array(v1TimeEntry) },
  { method: 'get', path: '/todos', summary: 'Personal to-dos of the token owner, outside projects', query: v1TodoQuerySchema, response: z.array(v1Todo) },
  { method: 'post', path: '/todos', summary: 'Add a personal to-do', body: v1CreateTodoSchema, response: v1Todo, status: 201 },
  { method: 'patch', path: '/todos/{id}', summary: 'Update a personal to-do, or check it with done: true', body: v1UpdateTodoSchema, response: v1Todo },
  { method: 'get', path: '/webhooks', summary: 'Outgoing webhooks of the workspace (admin)', response: z.array(v1Webhook) },
  { method: 'post', path: '/webhooks', summary: 'Create a webhook (admin). The response holds the signing secret, shown once.', body: v1CreateWebhookSchema, response: v1WebhookCreated, status: 201 },
  { method: 'patch', path: '/webhooks/{id}', summary: 'Update a webhook, or turn it back on (admin)', body: v1UpdateWebhookSchema, response: v1Webhook },
  { method: 'delete', path: '/webhooks/{id}', summary: 'Delete a webhook (admin)', status: 204 },
  { method: 'get', path: '/webhooks/{id}/deliveries', summary: 'The last 50 deliveries of a webhook, most recent first (admin)', response: z.array(v1WebhookDelivery) },
  { method: 'post', path: '/webhooks/{id}/test', summary: 'Send a ping event now and return the delivery (admin)', response: v1WebhookDelivery }
]

const webhookDescription = 'POSTed to the webhook URL. Headers: X-Balise-Event (the event), X-Balise-Delivery (delivery id, the same across retries), X-Balise-Timestamp (Unix time of the attempt, in seconds), X-Balise-Signature (sha256= followed by the HMAC-SHA256 hex of `<timestamp>.<raw body>`, keyed with the secret; reject a timestamp older than 5 minutes). Answer with a 2xx within 10 seconds; otherwise the delivery is retried after 1 min, 5 min, 30 min, 2 h and 6 h, and the webhook is disabled after 5 deliveries failed in a row.'

function webhookSpecs() {
  return Object.fromEntries(Object.entries(v1WebhookPayloads).map(([event, schema]) => [event, {
    post: {
      summary: event,
      description: webhookDescription,
      requestBody: { required: true, content: { 'application/json': { schema: jsonSchema(schema, 'output') } } },
      responses: { 200: { description: 'Received' } }
    }
  }]))
}

function jsonSchema(schema: z.ZodType, io: 'input' | 'output') {
  return z.toJSONSchema(schema, { io, unrepresentable: 'any' })
}

function queryParameters(schema: z.ZodObject) {
  const { properties = {}, required = [] } = jsonSchema(schema, 'input') as { properties?: Record<string, { description?: string }>, required?: string[] }
  return Object.entries(properties).map(([name, property]) => ({
    name,
    in: 'query',
    required: required.includes(name),
    description: property.description,
    schema: property
  }))
}

export function buildOpenApi() {
  const paths: Record<string, Record<string, unknown>> = {}
  for (const op of operations) {
    const status = String(op.status ?? 200)
    paths[op.path] ??= {}
    paths[op.path]![op.method] = {
      summary: op.summary,
      security: [{ token: [op.method === 'get' ? 'read' : 'write'] }],
      parameters: [
        ...Object.entries(pathParameters).filter(([name]) => op.path.includes(`{${name}}`)).map(([, parameter]) => parameter),
        ...(op.query ? queryParameters(op.query) : [])
      ],
      ...(op.body && { requestBody: { required: true, content: { 'application/json': { schema: jsonSchema(op.body, 'input') } } } }),
      responses: {
        [status]: op.response
          ? { description: 'OK', content: { 'application/json': { schema: jsonSchema(op.response, 'output') } } }
          : { description: 'No content' },
        default: { description: 'Error', content: { 'application/json': { schema: jsonSchema(v1Error, 'output') } } }
      }
    }
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'Balise API',
      version: '1.0.0',
      description: 'Public API of Balise. A token belongs to one workspace and carries the read and/or write scope. Tasks are referenced as KEY-123.'
    },
    servers: [{ url: '/api/v1' }],
    components: {
      securitySchemes: { token: { type: 'http', scheme: 'bearer', description: 'API token created in Settings > API tokens' } }
    },
    paths,
    webhooks: webhookSpecs()
  }
}
