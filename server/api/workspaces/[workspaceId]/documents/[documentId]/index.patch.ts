import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { documentParamsSchema, updateDocumentSchema } from '#shared/schemas/documents'
import { updateDocument } from '../../../../../services/documents'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, documentId } = readValidatedParams(event, documentParamsSchema)
  const input = await readValidatedBody(event, updateDocumentSchema)
  return updateDocument(useDb(), user.id, workspaceId, documentId, input)
})
