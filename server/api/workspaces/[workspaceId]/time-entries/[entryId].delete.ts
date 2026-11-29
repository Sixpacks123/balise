import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { timeEntryParamsSchema } from '#shared/schemas/time'
import { deleteTimeEntry } from '../../../../services/time'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, entryId } = readValidatedParams(event, timeEntryParamsSchema)
  await deleteTimeEntry(useDb(), user.id, workspaceId, entryId)
  setResponseStatus(event, 204)
})
