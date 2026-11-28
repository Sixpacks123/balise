import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { projectParamsSchema, updateProjectSchema } from '#shared/schemas/projects'
import { updateProject } from '../../../../../services/projects'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, projectId } = readValidatedParams(event, projectParamsSchema)
  const input = await readValidatedBody(event, updateProjectSchema)
  return updateProject(useDb(), user.id, workspaceId, projectId, input)
})
