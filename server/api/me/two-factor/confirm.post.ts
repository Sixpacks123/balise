import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { twoFactorCodeSchema } from '#shared/schemas/auth'
import { confirmEnrollment } from '../../../services/two-factor'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { code } = await readValidatedBody(event, twoFactorCodeSchema)
  const result = await confirmEnrollment(useDb(), user.id, await twoFactorKey(), code)
  await audit(event, { actorId: user.id, action: 'auth.two_factor_enabled' })
  return result
})
