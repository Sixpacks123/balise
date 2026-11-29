import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { folderParamsSchema, updateFolderSchema } from '#shared/schemas/documents'
import { updateFolder } from '../../../../services/documents'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, folderId } = readValidatedParams(event, folderParamsSchema)
  const input = await readValidatedBody(event, updateFolderSchema)
  return updateFolder(useDb(), user.id, workspaceId, folderId, input)
})
