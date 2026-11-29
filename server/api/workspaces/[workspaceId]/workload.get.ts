import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { workloadQuerySchema } from '#shared/schemas/workload'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { getWorkload } from '../../../services/workload'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const { today } = await getValidatedQuery(event, workloadQuerySchema)
  return getWorkload(useDb(), user.id, workspaceId, today)
})
