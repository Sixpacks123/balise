import { defineEventHandler } from 'nuxt/server'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { deleteWorkspaceAsAdmin } from '../../../../services/admin-workspaces'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const workspace = await deleteWorkspaceAsAdmin(useDb(), user.id, workspaceId)
  await audit(event, { actorId: user.id, action: 'workspace.deleted', targetType: 'workspace', targetId: workspaceId, data: { name: workspace.name, byInstanceAdmin: true } })
  return { ok: true }
})
