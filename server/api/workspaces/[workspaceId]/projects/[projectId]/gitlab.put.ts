import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { linkGitlabSchema } from '#shared/schemas/gitlab'
import { projectParamsSchema } from '#shared/schemas/projects'
import { linkProject } from '../../../../../services/gitlab'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, projectId } = readValidatedParams(event, projectParamsSchema)
  const { path } = await readValidatedBody(event, linkGitlabSchema)
  return { link: await linkProject(useDb(), useGitlabClient(), user.id, workspaceId, projectId, path) }
})
