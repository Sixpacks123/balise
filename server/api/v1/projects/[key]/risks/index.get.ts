import { defineEventHandler } from 'nuxt/server'
import { v1ProjectParamsSchema } from '#shared/schemas/v1'
import { listRisks } from '../../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { key } = readValidatedParams(event, v1ProjectParamsSchema)
  return listRisks(useDb(), auth, key)
})
