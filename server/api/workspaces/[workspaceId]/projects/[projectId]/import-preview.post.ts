import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { taskImportSchema } from '#shared/schemas/imports'
import { projectParamsSchema } from '#shared/schemas/projects'
import { previewImport } from '../../../../../services/imports'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, projectId } = readValidatedParams(event, projectParamsSchema)
  const input = await readValidatedBody(event, taskImportSchema)
  return previewImport(useDb(), user.id, workspaceId, projectId, input, useRuntimeConfig().importMaxBytes)
})
