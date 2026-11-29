import { defineEventHandler } from 'nuxt/server'
import { intakeParamsSchema } from '#shared/schemas/intake'
import { declineIntakeRequest } from '../../../../../services/intake'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, requestId } = readValidatedParams(event, intakeParamsSchema)
  const request = await declineIntakeRequest(useDb(), user.id, workspaceId, requestId)
  if (request.formId) {
    await mailRequester(request, 'declined')
  }
  return request
})
