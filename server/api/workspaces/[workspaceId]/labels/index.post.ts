import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { createLabelSchema } from '#shared/schemas/tasks'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { createLabel } from '../../../../services/labels'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, createLabelSchema)
  return createLabel(useDb(), user.id, workspaceId, input)
})
