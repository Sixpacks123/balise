import { createError, defineEventHandler, readValidatedBody } from 'nuxt/server'
import { changePasswordSchema } from '#shared/schemas/auth'
import { findActiveUser, setPassword } from '../../services/users'

export default defineEventHandler(async (event) => {
  const { user, sessionId } = await requireSessionId(event)
  const input = await readValidatedBody(event, changePasswordSchema)
  const db = useDb()
  const account = await findActiveUser(db, user.id)
  if (!account || !(await verifyPassword(account.passwordHash, input.currentPassword))) {
    throw createError({ status: 400, message: 'Current password is incorrect' })
  }
  await setPassword(db, user.id, await hashPassword(input.newPassword), { keepSessionId: sessionId })
  await audit(event, { actorId: user.id, action: 'auth.password_changed' })
  return { ok: true }
})
