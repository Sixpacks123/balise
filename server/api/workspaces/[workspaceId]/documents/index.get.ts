import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { documentQuerySchema } from '#shared/schemas/documents'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { listDocuments } from '../../../../services/documents'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const { projectId } = await getValidatedQuery(event, documentQuerySchema)
  return listDocuments(useDb(), user.id, workspaceId, projectId)
})
