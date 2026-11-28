import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { labelParamsSchema } from '#shared/schemas/tasks'
import { deleteLabel } from '../../../../services/labels'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, labelId } = readValidatedParams(event, labelParamsSchema)
  await deleteLabel(useDb(), user.id, workspaceId, labelId)
  setResponseStatus(event, 204)
})
