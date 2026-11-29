import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { registerQuerySchema } from '#shared/schemas/registers'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { listRisks } from '../../../../services/registers'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const { projectId } = await getValidatedQuery(event, registerQuerySchema)
  return listRisks(useDb(), user.id, workspaceId, projectId)
})
