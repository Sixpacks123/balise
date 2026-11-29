import { defineEventHandler } from 'nuxt/server'
import { noteParamsSchema } from '#shared/schemas/memory'
import { deleteNote } from '../../../../services/memory'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, noteId } = readValidatedParams(event, noteParamsSchema)
  await deleteNote(useDb(), user.id, workspaceId, noteId)
  return { ok: true }
})
