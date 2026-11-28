import * as z from 'zod'
import { gitlabItemKinds } from './gitlab'
import { projectKeySchema } from './projects'
import { labelColors, taskPriorities, taskRefSchema, taskStatuses } from './tasks'
import { roles, tokenScopes } from './workspaces'

const status = z.enum(taskStatuses)
const priority = z.enum(taskPriorities)
const assignee = z.union([z.literal('me'), z.email().trim().toLowerCase()])

const csv = <T extends z.ZodType>(item: T) => z.preprocess(
  value => typeof value === 'string' ? value.split(',').map(part => part.trim()).filter(Boolean) : value,
  z.array(item)
)

export const v1TaskQuerySchema = z.object({
  project: projectKeySchema.optional().describe('Project key, e.g. BAL'),
  status: csv(status).optional().describe('One or more statuses, comma separated in a query string'),
  assignee: assignee.optional().describe('Member email, or "me"'),
  label: z.string().trim().min(1).optional().describe('Label name'),
  q: z.string().trim().max(200).optional().describe('Text searched in task titles'),
  limit: z.coerce.number().int().min(1).max(200).default(50)
})

export const v1CreateTaskSchema = z.object({
  project: projectKeySchema.describe('Project key, e.g. BAL'),
  title: z.string().trim().min(1).max(300),
  description: z.string().max(20000).default('').describe('Markdown'),
  status: status.default('todo'),
  priority: priority.default('none'),
  assignee: assignee.nullable().default(null).describe('Member email, or "me"'),
  due: z.iso.date().nullable().default(null).describe('Due date, YYYY-MM-DD'),
  labels: z.array(z.string().trim().min(1)).max(20).default([]).describe('Existing label names')
})

export const v1UpdateTaskSchema = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  description: z.string().max(20000).optional().describe('Markdown, replaces the current description'),
  status: status.optional(),
  priority: priority.optional(),
  assignee: assignee.nullable().optional().describe('Member email, "me", or null to unassign'),
  due: z.iso.date().nullable().optional().describe('YYYY-MM-DD, or null to clear'),
  labels: z.array(z.string().trim().min(1)).max(20).optional().describe('Replaces all labels')
})

export const v1TaskRefParamsSchema = z.object({
  ref: taskRefSchema.describe('Task reference, e.g. BAL-12')
})

export const v1ProjectParamsSchema = z.object({
  key: projectKeySchema
})

export const v1CreateProjectSchema = z.object({
  key: projectKeySchema.describe('2 to 10 letters or digits, used in task references'),
  name: z.string().trim().min(1).max(100),
  description: z.string().max(5000).default('')
})

export const v1CreateLabelSchema = z.object({
  name: z.string().trim().min(1).max(50),
  color: z.enum(labelColors).default('neutral')
})

export const v1CommentSchema = z.object({
  body: z.string().trim().min(1).max(20000).describe('Markdown')
})

export const v1Me = z.object({
  workspace: z.string(),
  user: z.string().describe('Email of the token owner'),
  role: z.enum(roles),
  scopes: z.array(z.enum(tokenScopes))
})

export const v1Project = z.object({
  key: z.string(),
  name: z.string(),
  description: z.string(),
  archived: z.boolean()
})

export const v1Member = z.object({
  email: z.string(),
  name: z.string(),
  role: z.enum(roles)
})

export const v1Label = z.object({
  name: z.string(),
  color: z.enum(labelColors)
})

export const v1Task = z.object({
  ref: z.string(),
  title: z.string(),
  status,
  priority,
  assignee: z.string().nullable().describe('Member email'),
  due: z.string().nullable(),
  labels: z.array(z.string()),
  updated: z.string()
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
  updated: z.string()
})

export const v1GitlabQuerySchema = z.object({
  kind: z.enum(gitlabItemKinds).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(30)
})

export const v1TaskDetail = v1Task.extend({
  description: z.string(),
  comments: z.array(v1Comment),
  gitlab: z.array(v1GitlabItem.omit({ task: true })).describe('GitLab issues and merge requests that mention the task')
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
