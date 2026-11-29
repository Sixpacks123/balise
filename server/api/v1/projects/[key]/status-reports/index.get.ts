import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { v1ProjectParamsSchema, v1StatusReportQuerySchema } from '#shared/schemas/v1'
import { listStatusReports } from '../../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { key } = readValidatedParams(event, v1ProjectParamsSchema)
  const { limit } = await getValidatedQuery(event, v1StatusReportQuerySchema)
  return listStatusReports(useDb(), auth, key, limit)
})
