import { defineEventHandler, readValidatedBody, setResponseStatus } from 'nuxt/server'
import { v1CreateTodoSchema } from '#shared/schemas/v1'
import { createTodo } from '../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const input = await readValidatedBody(event, v1CreateTodoSchema)
  const todo = await createTodo(useDb(), auth, input)
  setResponseStatus(event, 201)
  return todo
})
