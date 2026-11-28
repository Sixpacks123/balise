import { defineEventHandler } from 'nuxt/server'
import { intakeFormParamsSchema } from '#shared/schemas/intake'
import { renewIntakeFormToken } from '../../../../../services/intake'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, formId } = readValidatedParams(event, intakeFormParamsSchema)
  return renewIntakeFormToken(useDb(), user.id, workspaceId, formId)
})
