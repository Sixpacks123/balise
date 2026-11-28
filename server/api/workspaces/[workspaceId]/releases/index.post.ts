import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { createReleaseSchema } from '#shared/schemas/planning'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { createRelease } from '../../../../services/planning'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, createReleaseSchema)
  return createRelease(useDb(), user.id, workspaceId, input)
})
