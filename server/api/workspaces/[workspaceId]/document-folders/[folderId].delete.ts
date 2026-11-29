import { defineEventHandler } from 'nuxt/server'
import { folderParamsSchema } from '#shared/schemas/documents'
import { deleteFolder } from '../../../../services/documents'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, folderId } = readValidatedParams(event, folderParamsSchema)
  await deleteFolder(useDb(), user.id, workspaceId, folderId)
  return { ok: true }
})
