import { createError, defineEventHandler } from 'nuxt/server'
import { getInstanceName, requireInstanceAdmin } from '../../services/admin'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  await requireInstanceAdmin(useDb(), user.id)
  const instance = await getInstanceName(useDb())
  let sent: boolean
  try {
    sent = await sendMail({ to: user.email, subject: `${instance} test email`, text: `This email confirms that ${instance} can send emails.` })
  } catch {
    throw createError({ status: 502, message: 'The SMTP server refused the email: check NUXT_SMTP_URL' })
  }
  await audit(event, { actorId: user.id, action: 'instance.test_email_sent', data: { to: user.email, sent } })
  return { sent, to: user.email }
})
