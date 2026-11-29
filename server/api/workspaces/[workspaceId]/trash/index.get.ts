import { defineEventHandler } from 'nuxt/server'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { listTrash } from '../../../../services/trash'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  return listTrash(useDb(), user.id, workspaceId, useRuntimeConfig().trashRetentionDays)
})
