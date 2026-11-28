import * as z from 'zod'
import {
  v1CommentSchema, v1Comment, v1CreateLabelSchema, v1GitlabItem, v1GitlabQuerySchema, v1CreateProjectSchema, v1CreateTaskSchema, v1Error, v1Label, v1Me, v1Member,
  v1Project, v1Task, v1TaskDetail, v1TaskQuerySchema, v1UpdateTaskSchema
} from '#shared/schemas/v1'

type Operation = {
  method: 'get' | 'post' | 'patch' | 'delete'
  path: string
  summary: string
  query?: z.ZodObject
  body?: z.ZodType
  response?: z.ZodType
  status?: number
}

const pathParameters = {
  ref: { name: 'ref', in: 'path', required: true, description: 'Task reference, e.g. BAL-12', schema: { type: 'string' } },
  key: { name: 'key', in: 'path', required: true, description: 'Project key, e.g. BAL', schema: { type: 'string' } }
}

export const operations: Operation[] = [
  { method: 'get', path: '/me', summary: 'Workspace, user, role and scopes of the token', response: v1Me },
  { method: 'get', path: '/members', summary: 'Members of the workspace', response: z.array(v1Member) },
  { method: 'get', path: '/projects', summary: 'Active projects', response: z.array(v1Project) },
  { method: 'post', path: '/projects', summary: 'Create a project (admin)', body: v1CreateProjectSchema, response: v1Project, status: 201 },
  { method: 'get', path: '/projects/{key}/gitlab', summary: 'GitLab issues, merge requests, pipelines, tags and releases of a project, most recent first', query: v1GitlabQuerySchema, response: z.array(v1GitlabItem) },
  { method: 'get', path: '/labels', summary: 'Labels of the workspace', response: z.array(v1Label) },
  { method: 'post', path: '/labels', summary: 'Create a label', body: v1CreateLabelSchema, response: v1Label, status: 201 },
  { method: 'get', path: '/tasks', summary: 'Search tasks', query: v1TaskQuerySchema, response: z.array(v1Task) },
  { method: 'post', path: '/tasks', summary: 'Create a task', body: v1CreateTaskSchema, response: v1TaskDetail, status: 201 },
  { method: 'get', path: '/tasks/{ref}', summary: 'A task with its description and comments', response: v1TaskDetail },
  { method: 'patch', path: '/tasks/{ref}', summary: 'Update a task. Only the given fields change.', body: v1UpdateTaskSchema, response: v1TaskDetail },
  { method: 'delete', path: '/tasks/{ref}', summary: 'Delete a task', status: 204 },
  { method: 'post', path: '/tasks/{ref}/comments', summary: 'Comment on a task', body: v1CommentSchema, response: v1Comment, status: 201 }
]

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
    paths
  }
}
