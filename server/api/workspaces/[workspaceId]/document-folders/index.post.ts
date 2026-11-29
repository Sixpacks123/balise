import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { createFolderSchema } from '#shared/schemas/documents'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { createFolder } from '../../../../services/documents'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, createFolderSchema)
  return createFolder(useDb(), user.id, workspaceId, input)
})
