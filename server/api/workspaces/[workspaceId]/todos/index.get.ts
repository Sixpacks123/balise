import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { todoQuerySchema } from '#shared/schemas/todos'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { listTodos } from '../../../../services/todos'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const query = await getValidatedQuery(event, todoQuerySchema)
  return listTodos(useDb(), user.id, workspaceId, query)
})
