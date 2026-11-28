import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { intakeQuerySchema } from '#shared/schemas/intake'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { listIntakeRequests } from '../../../../services/intake'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const query = await getValidatedQuery(event, intakeQuerySchema)
  return listIntakeRequests(useDb(), user.id, workspaceId, query)
})
