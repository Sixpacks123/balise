import { createError, defineEventHandler, readValidatedBody } from 'nuxt/server'
import { loginSchema } from '#shared/schemas/auth'
import { canSignInWithPassword } from '../../services/admin'
import { assertNotLocked, clearRateLimit, lockKey, recordFailedLogin } from '../../services/limits'
import { ensureInstanceAdmin, findUserByEmail } from '../../services/users'

let unknownUserHash: Promise<string> | undefined

export default defineEventHandler(async (event) => {
  await limitByIp(event, 'login')
  const input = await readValidatedBody(event, loginSchema)
  const db = useDb()
  const { loginMaxAttempts } = useRuntimeConfig()
  await assertNotLocked(db, input.email, loginMaxAttempts)
  const user = await findUserByEmail(db, input.email)
  // An unknown email costs the same hashing time as a wrong password, so timing does not tell which accounts exist.
  const valid = await verifyPassword(user?.passwordHash ?? await (unknownUserHash ??= hashPassword('')), input.password)
  if (!user || !valid) {
    const { count } = await recordFailedLogin(db, input.email)
    const locked = count >= loginMaxAttempts
    await audit(event, { actorId: user?.id ?? null, action: locked ? 'auth.login_locked' : 'auth.login_failed', data: { email: input.email, attempts: count } })
    throw createError({ status: 401, message: 'Invalid email or password' })
  }
  await clearRateLimit(db, lockKey(input.email))
  if (!(await canSignInWithPassword(db, user))) {
    await audit(event, { actorId: user.id, action: 'auth.login_failed', data: { email: input.email, reason: 'password_login_disabled' } })
    throw createError({ status: 403, message: 'Password sign-in is disabled, use single sign-on' })
  }
  if (user.disabledAt) {
    await audit(event, { actorId: user.id, action: 'auth.login_failed', data: { email: input.email, reason: 'disabled' } })
    throw createError({ status: 403, message: 'This account is disabled' })
  }
  await ensureInstanceAdmin(db)
  if (user.totpEnabledAt) {
    await requireSecondFactor(event, user.id)
    return { twoFactor: true as const }
  }
  await completeLogin(event, user)
  return { twoFactor: false as const }
})
