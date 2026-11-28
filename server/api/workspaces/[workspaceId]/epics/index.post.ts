import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { createEpicSchema } from '#shared/schemas/epics'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { createEpic } from '../../../../services/epics'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, createEpicSchema)
  return createEpic(useDb(), user.id, workspaceId, input)
})
