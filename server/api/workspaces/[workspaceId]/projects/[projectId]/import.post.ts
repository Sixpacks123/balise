import { createError, defineEventHandler, readValidatedBody, setResponseStatus } from 'nuxt/server'
import { importMaxBytes, taskImportSchema } from '#shared/schemas/imports'
import { projectParamsSchema } from '#shared/schemas/projects'
import { importTasks } from '../../../../../services/imports'

// The file travels as a JSON string: its escaping may double its size.
const maxBody = importMaxBytes * 2

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  if (Number(event.req.headers.get('content-length') ?? 0) > maxBody) {
    throw createError({ status: 413, message: `The file is larger than ${importMaxBytes / 1_000_000} MB` })
  }
  const { workspaceId, projectId } = readValidatedParams(event, projectParamsSchema)
  const input = await readValidatedBody(event, taskImportSchema)
  const result = await importTasks(useDb(), user.id, workspaceId, projectId, input)
  setResponseStatus(event, 201)
  return result
})
