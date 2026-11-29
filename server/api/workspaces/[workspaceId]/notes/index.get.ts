import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { noteQuerySchema } from '#shared/schemas/memory'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { listNotes } from '../../../../services/memory'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const { projectId } = await getValidatedQuery(event, noteQuerySchema)
  return listNotes(useDb(), user.id, workspaceId, projectId)
})
