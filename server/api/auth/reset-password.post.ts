import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { resetPasswordSchema } from '#shared/schemas/auth'
import { assertPasswordPolicy } from '../../services/password-policy'
import { canSignInWithPassword } from '../../services/admin'
import { resetPassword } from '../../services/passwords'

export default defineEventHandler(async (event) => {
  await limitByIp(event, 'passwordReset')
  const input = await readValidatedBody(event, resetPasswordSchema)
  assertPasswordPolicy(input.password, passwordPolicy())
  const db = useDb()
  const user = await resetPassword(db, input.token, await hashPassword(input.password))
  await audit(event, { actorId: user.id, action: 'auth.password_reset' })
  if (user.totpEnabledAt || !(await canSignInWithPassword(db, user))) {
    return { signIn: true }
  }
  await startSession(event, user)
  return { signIn: false }
})
