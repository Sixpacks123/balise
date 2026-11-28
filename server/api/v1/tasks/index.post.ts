import { defineEventHandler, readValidatedBody, setResponseStatus } from 'nuxt/server'
import { v1CreateTaskSchema } from '#shared/schemas/v1'
import { createTask } from '../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const input = await readValidatedBody(event, v1CreateTaskSchema)
  const task = await createTask(useDb(), auth, input)
  setResponseStatus(event, 201)
  return task
})
