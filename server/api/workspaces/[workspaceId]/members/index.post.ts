import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { addMemberSchema, workspaceParamsSchema } from '#shared/schemas/workspaces'
import { addMember } from '../../../../services/members'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, addMemberSchema)
  return addMember(useDb(), user.id, workspaceId, input)
})
