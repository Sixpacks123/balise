import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { v1TodoParamsSchema, v1UpdateTodoSchema } from '#shared/schemas/v1'
import { updateTodo } from '../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { id } = readValidatedParams(event, v1TodoParamsSchema)
  const input = await readValidatedBody(event, v1UpdateTodoSchema)
  return updateTodo(useDb(), auth, id, input)
})
