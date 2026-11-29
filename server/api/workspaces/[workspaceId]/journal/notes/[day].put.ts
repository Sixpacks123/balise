import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { journalNoteParamsSchema, journalNoteSchema } from '#shared/schemas/journal'
import { saveJournalNote } from '../../../../../services/journal'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, day } = readValidatedParams(event, journalNoteParamsSchema)
  const { body } = await readValidatedBody(event, journalNoteSchema)
  return saveJournalNote(useDb(), user.id, workspaceId, day, body)
})
