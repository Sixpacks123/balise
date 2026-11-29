import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { intakeFormParamsSchema } from '#shared/schemas/intake'
import { deleteIntakeForm } from '../../../../../services/intake'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, formId } = readValidatedParams(event, intakeFormParamsSchema)
  await deleteIntakeForm(useDb(), user.id, workspaceId, formId)
  setResponseStatus(event, 204)
})
