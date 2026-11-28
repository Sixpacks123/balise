import { createError, defineEventHandler, readValidatedBody } from 'nuxt/server'
import { twoFactorCodeSchema } from '#shared/schemas/auth'
import { enforceRateLimit } from '../../services/limits'
import { verifySecondFactor } from '../../services/two-factor'
import { findActiveUser } from '../../services/users'

export default defineEventHandler(async (event) => {
  const { code } = await readValidatedBody(event, twoFactorCodeSchema)
  const { secure } = await getUserSession(event)
  const pending = secure?.pendingTwoFactor
  if (!pending || pending.expiresAt < Date.now()) {
    throw createError({ status: 401, message: 'Sign in again' })
  }
  const db = useDb()
  await enforceRateLimit(db, `two-factor:${pending.userId}`, 10, 15 * 60 * 1000)
  const user = await findActiveUser(db, pending.userId)
  if (!user || !(await verifySecondFactor(db, user.id, await twoFactorKey(), code))) {
    await audit(event, { actorId: pending.userId, action: 'auth.two_factor_failed' })
    throw createError({ status: 400, message: 'Invalid code' })
  }
  await completeLogin(event, user)
  return { id: user.id }
})
