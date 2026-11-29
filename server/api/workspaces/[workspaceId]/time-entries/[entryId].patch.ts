import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { timeEntryParamsSchema, updateTimeEntrySchema } from '#shared/schemas/time'
import { updateTimeEntry } from '../../../../services/time'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, entryId } = readValidatedParams(event, timeEntryParamsSchema)
  const input = await readValidatedBody(event, updateTimeEntrySchema)
  return updateTimeEntry(useDb(), user.id, workspaceId, entryId, input)
})
