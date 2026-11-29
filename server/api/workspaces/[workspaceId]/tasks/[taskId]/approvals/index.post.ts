import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { requestApprovalSchema } from '#shared/schemas/approvals'
import { taskParamsSchema } from '#shared/schemas/tasks'
import { requestApproval } from '../../../../../../services/approvals'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, taskId } = readValidatedParams(event, taskParamsSchema)
  const input = await readValidatedBody(event, requestApprovalSchema)
  return requestApproval(useDb(), user.id, workspaceId, taskId, input)
})
