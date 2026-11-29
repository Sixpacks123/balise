import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { tableLayoutQuerySchema } from '#shared/schemas/layouts'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { getTableLayout } from '../../../../services/layouts'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const { projectId } = await getValidatedQuery(event, tableLayoutQuerySchema)
  return getTableLayout(useDb(), user.id, workspaceId, projectId ?? null)
})
