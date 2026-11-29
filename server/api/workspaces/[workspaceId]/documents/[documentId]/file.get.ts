import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { documentFileQuerySchema, documentParamsSchema } from '#shared/schemas/documents'
import { getDocumentFile } from '../../../../../services/documents'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, documentId } = readValidatedParams(event, documentParamsSchema)
  const { version } = await getValidatedQuery(event, documentFileQuerySchema)
  return fileResponse(await getDocumentFile(useDb(), user.id, workspaceId, documentId, version))
})
