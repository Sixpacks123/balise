import { defineEventHandler } from 'nuxt/server'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { deleteWorkspace } from '../../../services/workspaces'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  await deleteWorkspace(useDb(), user.id, workspaceId)
  await audit(event, { actorId: user.id, action: 'workspace.deleted', targetType: 'workspace', targetId: workspaceId })
  return { ok: true }
})
