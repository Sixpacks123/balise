import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { guestProjectsSchema, memberParamsSchema } from '#shared/schemas/workspaces'
import { setGuestProjects } from '../../../../../services/members'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, userId } = readValidatedParams(event, memberParamsSchema)
  const { projectIds } = await readValidatedBody(event, guestProjectsSchema)
  return setGuestProjects(useDb(), user.id, workspaceId, userId, projectIds)
})
