import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { statusReportParamsSchema, updateStatusReportSchema } from '#shared/schemas/status-reports'
import { updateStatusReport } from '../../../../../services/status-reports'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, reportId } = readValidatedParams(event, statusReportParamsSchema)
  const input = await readValidatedBody(event, updateStatusReportSchema)
  return updateStatusReport(useDb(), user.id, workspaceId, reportId, input)
})
