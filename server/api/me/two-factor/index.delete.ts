import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { twoFactorCodeSchema } from '#shared/schemas/auth'
import { disableTwoFactor, getTwoFactorPolicy } from '../../../services/two-factor'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { code } = await readValidatedBody(event, twoFactorCodeSchema)
  const db = useDb()
  await disableTwoFactor(db, user.id, await twoFactorKey(), code, await getTwoFactorPolicy(db))
  await audit(event, { actorId: user.id, action: 'auth.two_factor_disabled' })
  return { ok: true }
})
