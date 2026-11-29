import { defineEventHandler } from 'nuxt/server'
import { statusReportParamsSchema } from '#shared/schemas/status-reports'
import { getStatusReport } from '../../../../../services/status-reports'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, reportId } = readValidatedParams(event, statusReportParamsSchema)
  return getStatusReport(useDb(), user.id, workspaceId, reportId)
})
