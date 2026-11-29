import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { intakeFormQuerySchema } from '#shared/schemas/intake'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { getIntakeForm } from '../../../../services/intake'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const { projectId } = await getValidatedQuery(event, intakeFormQuerySchema)
  return { form: await getIntakeForm(useDb(), user.id, workspaceId, projectId ?? null) }
})
