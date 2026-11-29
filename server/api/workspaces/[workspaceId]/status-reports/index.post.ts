import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { createStatusReportSchema } from '#shared/schemas/status-reports'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { createStatusReport } from '../../../../services/status-reports'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, createStatusReportSchema)
  return createStatusReport(useDb(), user.id, workspaceId, input)
})
