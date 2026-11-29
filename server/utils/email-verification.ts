import type { RequestEvent } from 'nuxt/server'
import { getInstanceName } from '../services/admin'
import { createEmailVerification } from '../services/email-verification'
import { hitRateLimit } from '../services/limits'

/**
 * Mails a verification link to the account's email, at most 5 an hour. Never throws: the account exists whatever happens to the mail.
 * False when the email is verified already or nothing was sent.
 */
export async function sendEmailVerification(event: RequestEvent, userId: string) {
  try {
    const db = useDb()
    const { count } = await hitRateLimit(db, `verify-email:user:${userId}`, 60 * 60 * 1000)
    const link = count > 5 ? null : await createEmailVerification(db, userId)
    if (!link) {
      return false
    }
    return await sendMail({
      to: link.email,
      subject: `Confirm your email for ${await getInstanceName(db)}`,
      text: `Open this link to confirm this address is yours. It expires in 24 hours.\n\n${appUrl(event, `/verify-email?token=${link.token}`)}\n\nIf you did not ask for it, ignore this email.`
    })
  } catch {
    console.error('[mail] verification email failed')
    return false
  }
}
