import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { transferOwnershipSchema, workspaceParamsSchema } from '#shared/schemas/workspaces'
import { transferOwnership } from '../../../services/workspaces'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, transferOwnershipSchema)
  await transferOwnership(useDb(), user.id, workspaceId, input)
  return { ok: true }
})
