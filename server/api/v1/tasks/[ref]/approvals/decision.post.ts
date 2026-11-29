import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { v1DecideApprovalSchema, v1TaskRefParamsSchema } from '#shared/schemas/v1'
import { decideTaskApproval } from '../../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { ref } = readValidatedParams(event, v1TaskRefParamsSchema)
  const input = await readValidatedBody(event, v1DecideApprovalSchema)
  return decideTaskApproval(useDb(), auth, ref, input)
})
