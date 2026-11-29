import { defineEventHandler } from 'nuxt/server'
import { importMaxBodyBytes, taskImportSchema } from '#shared/schemas/imports'
import { projectParamsSchema } from '#shared/schemas/projects'
import { previewImport } from '../../../../../services/imports'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, projectId } = readValidatedParams(event, projectParamsSchema)
  const input = await readLimitedBody(event, taskImportSchema, importMaxBodyBytes)
  return previewImport(useDb(), user.id, workspaceId, projectId, input)
})
