import { createError, defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { uploadDocumentSchema } from '#shared/schemas/documents'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { uploadDocument } from '../../../../services/documents'

/** The body is the file itself, written to the storage as it arrives; the query names it and says where it goes. */
export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await getValidatedQuery(event, uploadDocumentSchema)
  if (!event.req.body) {
    throw createError({ status: 400, message: 'Send the file as the request body' })
  }
  return uploadDocument(useDb(), user.id, workspaceId, input, event.req.body, useFiles())
})
