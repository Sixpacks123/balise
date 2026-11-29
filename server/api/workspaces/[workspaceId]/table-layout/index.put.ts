import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { saveTableLayoutSchema } from '#shared/schemas/layouts'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { saveTableLayout } from '../../../../services/layouts'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const { projectId, ...layout } = await readValidatedBody(event, saveTableLayoutSchema)
  return saveTableLayout(useDb(), user.id, workspaceId, projectId, layout)
})
