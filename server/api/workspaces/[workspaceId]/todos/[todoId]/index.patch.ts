import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { todoParamsSchema, updateTodoSchema } from '#shared/schemas/todos'
import { updateTodo } from '../../../../../services/todos'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, todoId } = readValidatedParams(event, todoParamsSchema)
  const input = await readValidatedBody(event, updateTodoSchema)
  return updateTodo(useDb(), user.id, workspaceId, todoId, input)
})
