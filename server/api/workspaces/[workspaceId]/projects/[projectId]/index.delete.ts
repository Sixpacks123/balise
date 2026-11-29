import { defineEventHandler } from 'nuxt/server'
import { projectParamsSchema } from '#shared/schemas/projects'
import { deleteExampleProject } from '../../../../../services/onboarding'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, projectId } = readValidatedParams(event, projectParamsSchema)
  await deleteExampleProject(useDb(), user.id, workspaceId, projectId)
  return { ok: true }
})
