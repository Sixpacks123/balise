import { createError, defineEventHandler, readValidatedBody } from 'nuxt/server'
import { loginSchema } from '#shared/schemas/auth'
import { ensureInstanceAdmin, findUserByEmail, recordLogin } from '../../services/users'

export default defineEventHandler(async (event) => {
  const input = await readValidatedBody(event, loginSchema)
  const db = useDb()
  const user = await findUserByEmail(db, input.email)
  if (!user || !(await verifyPassword(user.passwordHash, input.password))) {
    await audit(event, { actorId: user?.id ?? null, action: 'auth.login_failed', data: { email: input.email } })
    throw createError({ status: 401, message: 'Invalid email or password' })
  }
  if (user.disabledAt) {
    await audit(event, { actorId: user.id, action: 'auth.login_failed', data: { email: input.email, reason: 'disabled' } })
    throw createError({ status: 403, message: 'This account is disabled' })
  }
  await ensureInstanceAdmin(db)
  await startSession(event, user)
  await recordLogin(db, user.id)
  await audit(event, { actorId: user.id, action: 'auth.login' })
  return { id: user.id }
})
