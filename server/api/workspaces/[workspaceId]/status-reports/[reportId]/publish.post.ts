import { defineEventHandler } from 'nuxt/server'
import { statusReportParamsSchema } from '#shared/schemas/status-reports'
import { publishStatusReport } from '../../../../../services/status-reports'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, reportId } = readValidatedParams(event, statusReportParamsSchema)
  return publishStatusReport(useDb(), user.id, workspaceId, reportId)
})
