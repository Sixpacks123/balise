import { defineEventHandler, readValidatedBody, setResponseStatus } from 'nuxt/server'
import { v1CreateLabelSchema } from '#shared/schemas/v1'
import { createLabel } from '../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const input = await readValidatedBody(event, v1CreateLabelSchema)
  const label = await createLabel(useDb(), auth, input)
  setResponseStatus(event, 201)
  return label
})
