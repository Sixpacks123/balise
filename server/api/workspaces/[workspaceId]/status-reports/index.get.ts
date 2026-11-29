import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { statusReportQuerySchema } from '#shared/schemas/status-reports'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { listStatusReports } from '../../../../services/status-reports'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const { projectId } = await getValidatedQuery(event, statusReportQuerySchema)
  return listStatusReports(useDb(), user.id, workspaceId, projectId)
})
