import { defineEventHandler } from 'nuxt/server'
import { approvalParamsSchema } from '#shared/schemas/approvals'
import { cancelApproval } from '../../../../../services/approvals'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, approvalId } = readValidatedParams(event, approvalParamsSchema)
  return cancelApproval(useDb(), user.id, workspaceId, approvalId)
})
