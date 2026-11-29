import { defineEventHandler } from 'nuxt/server'
import { v1StatusReportParamsSchema } from '#shared/schemas/v1'
import { getStatusReport } from '../../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { key, id } = readValidatedParams(event, v1StatusReportParamsSchema)
  return getStatusReport(useDb(), auth, key, id)
})
