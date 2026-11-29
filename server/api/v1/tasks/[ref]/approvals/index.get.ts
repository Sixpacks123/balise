import { defineEventHandler } from 'nuxt/server'
import { v1TaskRefParamsSchema } from '#shared/schemas/v1'
import { listTaskApprovals } from '../../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { ref } = readValidatedParams(event, v1TaskRefParamsSchema)
  return listTaskApprovals(useDb(), auth, ref)
})
