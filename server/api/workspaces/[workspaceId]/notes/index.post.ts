import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { createNoteSchema } from '#shared/schemas/memory'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { createNote } from '../../../../services/memory'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, createNoteSchema)
  return createNote(useDb(), user.id, workspaceId, input)
})
