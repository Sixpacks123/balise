import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { approvalParamsSchema, decideApprovalSchema } from '#shared/schemas/approvals'
import { decideApproval } from '../../../../../services/approvals'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, approvalId } = readValidatedParams(event, approvalParamsSchema)
  const input = await readValidatedBody(event, decideApprovalSchema)
  return decideApproval(useDb(), user.id, workspaceId, approvalId, input)
})
