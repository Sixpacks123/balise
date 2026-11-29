import { defineEventHandler, readValidatedBody, setResponseStatus } from 'nuxt/server'
import { v1RequestApprovalSchema, v1TaskRefParamsSchema } from '#shared/schemas/v1'
import { requestTaskApproval } from '../../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { ref } = readValidatedParams(event, v1TaskRefParamsSchema)
  const input = await readValidatedBody(event, v1RequestApprovalSchema)
  const approval = await requestTaskApproval(useDb(), auth, ref, input)
  setResponseStatus(event, 201)
  return approval
})
