import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { memberParamsSchema, updateMemberSchema } from '#shared/schemas/workspaces'
import { updateMemberRole } from '../../../../services/members'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, userId } = readValidatedParams(event, memberParamsSchema)
  const { role } = await readValidatedBody(event, updateMemberSchema)
  return updateMemberRole(useDb(), user.id, workspaceId, userId, role)
})
