import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { resetPasswordSchema } from '#shared/schemas/auth'
import { resetPassword } from '../../services/passwords'

export default defineEventHandler(async (event) => {
  const input = await readValidatedBody(event, resetPasswordSchema)
  const user = await resetPassword(useDb(), input.token, await hashPassword(input.password))
  await startSession(event, user)
  await audit(event, { actorId: user.id, action: 'auth.password_reset' })
  return { id: user.id }
})
