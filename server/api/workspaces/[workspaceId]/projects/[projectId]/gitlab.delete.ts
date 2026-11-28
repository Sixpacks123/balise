import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { projectParamsSchema } from '#shared/schemas/projects'
import { unlinkProject } from '../../../../../services/gitlab'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, projectId } = readValidatedParams(event, projectParamsSchema)
  await unlinkProject(useDb(), user.id, workspaceId, projectId)
  setResponseStatus(event, 204)
})
