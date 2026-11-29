import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { timeExportQuerySchema } from '#shared/schemas/time'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { exportTimeXlsx } from '../../../../services/exports'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const query = await getValidatedQuery(event, timeExportQuerySchema)
  const body = await exportTimeXlsx(useDb(), user.id, workspaceId, query)
  return new Response(body, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="time-${query.from ?? new Date().toISOString().slice(0, 10)}.xlsx"`
    }
  })
})
