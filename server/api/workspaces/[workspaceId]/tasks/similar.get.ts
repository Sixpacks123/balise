import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { similarTasksQuerySchema } from '#shared/schemas/task-relations'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { findSimilarTasks } from '../../../../services/search'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const { title } = await getValidatedQuery(event, similarTasksQuerySchema)
  return findSimilarTasks(useDb(), user.id, workspaceId, title)
})
