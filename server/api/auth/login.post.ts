import { createError, defineEventHandler, readValidatedBody } from 'nuxt/server'
import { loginSchema } from '#shared/schemas/auth'
import { findUserByEmail } from '../../services/users'

export default defineEventHandler(async (event) => {
  const input = await readValidatedBody(event, loginSchema)
  const user = await findUserByEmail(useDb(), input.email)
  if (!user || !(await verifyPassword(user.passwordHash, input.password))) {
    throw createError({ status: 401, message: 'Invalid email or password' })
  }
  await setUserSession(event, { user: { id: user.id, email: user.email, name: user.name } })
  return { id: user.id }
})
