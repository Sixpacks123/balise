import { defineEventHandler } from 'nuxt/server'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { listApiTokens } from '../../../../services/tokens'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  return listApiTokens(useDb(), user.id, workspaceId)
})
