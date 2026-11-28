import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { taskSelectionExportSchema } from '#shared/schemas/tasks'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { exportSelectedTasks } from '../../../../services/exports'

const contentTypes = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  md: 'text/markdown; charset=utf-8'
}

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, taskSelectionExportSchema)
  const body = await exportSelectedTasks(useDb(), user.id, workspaceId, input, appUrl(event, '/'))
  return new Response(body, {
    headers: {
      'Content-Type': contentTypes[input.format],
      'Content-Disposition': `attachment; filename="tasks-${new Date().toISOString().slice(0, 10)}.${input.format}"`
    }
  })
})
