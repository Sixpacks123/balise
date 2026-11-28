import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { registerSchema } from '#shared/schemas/auth'
import { registerUser } from '../../services/users'

export default defineEventHandler(async (event) => {
  const input = await readValidatedBody(event, registerSchema)
  const user = await registerUser(useDb(), { ...input, passwordHash: await hashPassword(input.password) })
  await startSession(event, user)
  await audit(event, { actorId: user.id, action: 'auth.register' })
  return { id: user.id }
})
