import { defineEventHandler } from 'nuxt/server'
import { documentParamsSchema } from '#shared/schemas/documents'
import { deleteDocument } from '../../../../../services/documents'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, documentId } = readValidatedParams(event, documentParamsSchema)
  await deleteDocument(useDb(), user.id, workspaceId, documentId, useFiles().storage)
  return { ok: true }
})
