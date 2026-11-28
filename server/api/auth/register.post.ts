import { createError, defineEventHandler, readValidatedBody } from 'nuxt/server'
import { registerSchema } from '#shared/schemas/auth'
import { createUser } from '../../services/users'

export default defineEventHandler(async (event) => {
  const input = await readValidatedBody(event, registerSchema)
  const user = await createUser(useDb(), {
    email: input.email,
    name: input.name,
    passwordHash: await hashPassword(input.password)
  })
  if (!user) {
    throw createError({ status: 409, message: 'Email already registered' })
  }
  await setUserSession(event, { user: { id: user.id, email: user.email, name: user.name } })
  return { id: user.id }
})
