import { defineEventHandler, readValidatedBody, setResponseStatus } from 'nuxt/server'
import { taskImportSchema } from '#shared/schemas/imports'
import { projectParamsSchema } from '#shared/schemas/projects'
import { importTasks } from '../../../../../services/imports'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, projectId } = readValidatedParams(event, projectParamsSchema)
  const input = await readValidatedBody(event, taskImportSchema)
  const result = await importTasks(useDb(), user.id, workspaceId, projectId, input, useRuntimeConfig().importMaxBytes)
  setResponseStatus(event, 201)
  return result
})
