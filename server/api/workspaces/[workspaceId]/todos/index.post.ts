import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { createTodoSchema } from '#shared/schemas/todos'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { createTodo } from '../../../../services/todos'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, createTodoSchema)
  return createTodo(useDb(), user.id, workspaceId, input)
})
