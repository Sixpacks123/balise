import { defineEventHandler } from 'nuxt/server'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { listLabels } from '../../../../services/labels'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  return listLabels(useDb(), user.id, workspaceId)
})
