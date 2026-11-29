import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { registerSchema } from '#shared/schemas/auth'
import { assertPasswordPolicy } from '../../services/password-policy'
import { registerUser } from '../../services/users'

export default defineEventHandler(async (event) => {
  await limitByIp(event, 'register')
  const input = await readValidatedBody(event, registerSchema)
  assertPasswordPolicy(input.password, passwordPolicy(input.email))
  const user = await registerUser(useDb(), { ...input, passwordHash: await hashPassword(input.password) })
  await startSession(event, user)
  await audit(event, { actorId: user.id, action: 'auth.register' })
  // Not awaited: the answer does not wait for the mail server.
  sendEmailVerification(event, user.id)
  return { id: user.id }
})
