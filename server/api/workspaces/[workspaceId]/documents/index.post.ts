import { createError, defineEventHandler } from 'nuxt/server'
import { uploadDocumentSchema } from '#shared/schemas/documents'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { uploadDocument } from '../../../../services/documents'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const { fields, file } = await readUploadedFile(event)
  const input = uploadDocumentSchema.safeParse(fields)
  if (!input.success) {
    throw createError({ status: 400, message: 'Invalid upload fields' })
  }
  return uploadDocument(useDb(), user.id, workspaceId, input.data, file, useFiles())
})
