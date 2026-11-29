import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { verifyEmailSchema } from '#shared/schemas/auth'
import { verifyEmail } from '../../services/email-verification'

/** Public: the link may be opened in a browser that is not signed in. */
export default defineEventHandler(async (event) => {
  await limitByIp(event, 'verifyEmail')
  const { token } = await readValidatedBody(event, verifyEmailSchema)
  const user = await verifyEmail(useDb(), token)
  await audit(event, { actorId: user.id, action: 'auth.email_verified' })
  return { email: user.email }
})
