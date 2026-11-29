import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { intakeFormParamsSchema, updateIntakeFormSchema } from '#shared/schemas/intake'
import { updateIntakeForm } from '../../../../../services/intake'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, formId } = readValidatedParams(event, intakeFormParamsSchema)
  const input = await readValidatedBody(event, updateIntakeFormSchema)
  return updateIntakeForm(useDb(), user.id, workspaceId, formId, input)
})
