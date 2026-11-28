import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { projectMemberParamsSchema, setProjectMemberSchema } from '#shared/schemas/projects'
import { setProjectMember } from '../../../../../../services/projects'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, projectId, userId } = readValidatedParams(event, projectMemberParamsSchema)
  const { role } = await readValidatedBody(event, setProjectMemberSchema)
  return setProjectMember(useDb(), user.id, workspaceId, projectId, userId, role)
})
