import { createError, defineEventHandler, readValidatedBody } from 'nuxt/server'
import { loginSchema } from '#shared/schemas/auth'
import { ensureInstanceAdmin, findUserByEmail } from '../../services/users'

export default defineEventHandler(async (event) => {
  const input = await readValidatedBody(event, loginSchema)
  const db = useDb()
  const user = await findUserByEmail(db, input.email)
  if (!user || !(await verifyPassword(user.passwordHash, input.password))) {
    throw createError({ status: 401, message: 'Invalid email or password' })
  }
  if (user.disabledAt) {
    throw createError({ status: 403, message: 'This account is disabled' })
  }
  await ensureInstanceAdmin(db)
  await setUserSession(event, { user: { id: user.id, email: user.email, name: user.name } })
  return { id: user.id }
})
