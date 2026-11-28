import { createError, defineEventHandler } from 'nuxt/server'
import { requireInstanceAdmin } from '../../services/admin'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  await requireInstanceAdmin(useDb(), user.id)
  let sent: boolean
  try {
    sent = await sendMail({ to: user.email, subject: 'Balise test email', text: 'This email confirms that Balise can send emails.' })
  } catch {
    throw createError({ status: 502, message: 'The SMTP server refused the email: check NUXT_SMTP_URL' })
  }
  await audit(event, { actorId: user.id, action: 'instance.test_email_sent', data: { to: user.email, sent } })
  return { sent, to: user.email }
})
