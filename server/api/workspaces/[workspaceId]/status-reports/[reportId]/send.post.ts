import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { sendStatusReportSchema, statusReportParamsSchema } from '#shared/schemas/status-reports'
import { sendStatusReport } from '../../../../../services/status-reports'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, reportId } = readValidatedParams(event, statusReportParamsSchema)
  const input = await readValidatedBody(event, sendStatusReportSchema)
  const link = (report: { projectKey: string, id: string }) => appUrl(event, `/projects/${report.projectKey}/reports?report=${report.id}`)
  return sendStatusReport(useDb(), user.id, workspaceId, reportId, input, link, sendMail)
})
