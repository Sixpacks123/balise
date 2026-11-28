import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { todoParamsSchema } from '#shared/schemas/todos'
import { deleteTodo } from '../../../../../services/todos'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, todoId } = readValidatedParams(event, todoParamsSchema)
  await deleteTodo(useDb(), user.id, workspaceId, todoId)
  setResponseStatus(event, 204)
})
