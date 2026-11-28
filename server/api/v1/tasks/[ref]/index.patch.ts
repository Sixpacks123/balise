import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { v1TaskRefParamsSchema, v1UpdateTaskSchema } from '#shared/schemas/v1'
import { updateTask } from '../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { ref } = readValidatedParams(event, v1TaskRefParamsSchema)
  const input = await readValidatedBody(event, v1UpdateTaskSchema)
  return updateTask(useDb(), auth, ref, input)
})
