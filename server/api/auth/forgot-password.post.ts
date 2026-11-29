import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { forgotPasswordSchema } from '#shared/schemas/auth'
import { getInstanceName } from '../../services/admin'
import { hitRateLimit } from '../../services/limits'
import { createPasswordReset } from '../../services/passwords'

export default defineEventHandler(async (event) => {
  await limitByIp(event, 'passwordReset')
  const { email } = await readValidatedBody(event, forgotPasswordSchema)
  const { count } = await hitRateLimit(useDb(), `password-reset:email:${email}`, 60 * 60 * 1000)
  if (count > 3) {
    return { ok: true }
  }
  const token = await createPasswordReset(useDb(), email)
  await audit(event, { actorId: null, action: 'auth.password_reset_requested', data: { email, known: !!token } })
  if (token) {
    const link = appUrl(event, `/reset-password?token=${token}`)
    // Not awaited: the time the mail server takes would tell which emails have an account.
    sendMail({
      to: email,
      subject: `Reset your ${await getInstanceName(useDb())} password`,
      text: `Open this link to choose a new password. It expires in one hour.\n\n${link}\n\nIf you did not ask for it, ignore this email.`
    }).catch(() => console.error('[mail] password reset email failed'))
  }
  return { ok: true }
})
