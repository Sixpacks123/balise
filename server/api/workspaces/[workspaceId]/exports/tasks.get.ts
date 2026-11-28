import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { taskExportQuerySchema } from '#shared/schemas/tasks'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { exportTasksXlsx } from '../../../../services/exports'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const query = await getValidatedQuery(event, taskExportQuerySchema)
  const body = await exportTasksXlsx(useDb(), user.id, workspaceId, query)
  return new Response(body, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="tasks-${new Date().toISOString().slice(0, 10)}.xlsx"`
    }
  })
})
