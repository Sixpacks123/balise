import { defineEventHandler } from 'nuxt/server'
import { v1RelatedParamsSchema } from '#shared/schemas/v1'
import { unrelateTask } from '../../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { ref, other } = readValidatedParams(event, v1RelatedParamsSchema)
  return unrelateTask(useDb(), auth, ref, other)
})
