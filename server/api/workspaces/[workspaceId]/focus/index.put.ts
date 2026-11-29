import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { setFocusSchema } from '#shared/schemas/focus'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { setFocus } from '../../../../services/focus'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const { taskId } = await readValidatedBody(event, setFocusSchema)
  return setFocus(useDb(), user.id, workspaceId, taskId)
})
