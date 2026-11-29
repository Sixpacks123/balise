import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { v1RegisterParamsSchema } from '#shared/schemas/v1'
import { riskToTask } from '../../../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { key, id } = readValidatedParams(event, v1RegisterParamsSchema)
  const risk = await riskToTask(useDb(), auth, key, id)
  setResponseStatus(event, 201)
  return risk
})
