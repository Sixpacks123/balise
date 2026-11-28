import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { convertTodoSchema, todoParamsSchema } from '#shared/schemas/todos'
import { convertTodo } from '../../../../../services/todos'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, todoId } = readValidatedParams(event, todoParamsSchema)
  const input = await readValidatedBody(event, convertTodoSchema)
  return convertTodo(useDb(), user.id, workspaceId, todoId, input)
})
