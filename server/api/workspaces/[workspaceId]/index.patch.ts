import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { renameWorkspaceSchema, workspaceParamsSchema } from '#shared/schemas/workspaces'
import { renameWorkspace } from '../../../services/workspaces'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, renameWorkspaceSchema)
  return renameWorkspace(useDb(), user.id, workspaceId, input)
})
