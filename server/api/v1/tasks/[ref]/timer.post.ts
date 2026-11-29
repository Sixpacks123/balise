import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { v1StartTimerSchema, v1TaskRefParamsSchema } from '#shared/schemas/v1'
import { startTimer } from '../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { ref } = readValidatedParams(event, v1TaskRefParamsSchema)
  const { day } = await readValidatedBody(event, v1StartTimerSchema)
  return startTimer(useDb(), auth, ref, day)
})
