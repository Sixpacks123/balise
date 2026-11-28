import { defineEventHandler } from 'nuxt/server'
import { projectMemberParamsSchema } from '#shared/schemas/projects'
import { removeProjectMember } from '../../../../../../services/projects'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, projectId, userId } = readValidatedParams(event, projectMemberParamsSchema)
  await removeProjectMember(useDb(), user.id, workspaceId, projectId, userId)
  return { ok: true }
})
