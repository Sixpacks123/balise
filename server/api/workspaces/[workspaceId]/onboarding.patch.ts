import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { updateOnboardingSchema } from '#shared/schemas/onboarding'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { setOnboardingHidden } from '../../../services/onboarding'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const { hidden } = await readValidatedBody(event, updateOnboardingSchema)
  return setOnboardingHidden(useDb(), user.id, workspaceId, hidden)
})
