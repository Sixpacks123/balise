import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { v1SubmitTaskSchema, v1TaskRefParamsSchema } from '#shared/schemas/v1'
import { submitTask } from '../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { ref } = readValidatedParams(event, v1TaskRefParamsSchema)
  const input = await readValidatedBody(event, v1SubmitTaskSchema)
  return submitTask(useDb(), auth, ref, input)
})
