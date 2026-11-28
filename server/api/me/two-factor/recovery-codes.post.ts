import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { twoFactorCodeSchema } from '#shared/schemas/auth'
import { regenerateRecoveryCodes } from '../../../services/two-factor'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { code } = await readValidatedBody(event, twoFactorCodeSchema)
  const result = await regenerateRecoveryCodes(useDb(), user.id, await twoFactorKey(), code)
  await audit(event, { actorId: user.id, action: 'auth.recovery_codes_regenerated' })
  return result
})
