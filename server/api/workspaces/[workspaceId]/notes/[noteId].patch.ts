import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { noteParamsSchema, updateNoteSchema } from '#shared/schemas/memory'
import { updateNote } from '../../../../services/memory'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, noteId } = readValidatedParams(event, noteParamsSchema)
  const input = await readValidatedBody(event, updateNoteSchema)
  return updateNote(useDb(), user.id, workspaceId, noteId, input)
})
