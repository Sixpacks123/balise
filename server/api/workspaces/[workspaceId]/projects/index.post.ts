import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { createProjectSchema } from '#shared/schemas/projects'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { createProject } from '../../../../services/projects'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, createProjectSchema)
  return createProject(useDb(), user.id, workspaceId, input)
})
