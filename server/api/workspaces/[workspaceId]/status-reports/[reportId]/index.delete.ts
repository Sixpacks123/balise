import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { statusReportParamsSchema } from '#shared/schemas/status-reports'
import { deleteStatusReport } from '../../../../../services/status-reports'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, reportId } = readValidatedParams(event, statusReportParamsSchema)
  await deleteStatusReport(useDb(), user.id, workspaceId, reportId)
  setResponseStatus(event, 204)
})
