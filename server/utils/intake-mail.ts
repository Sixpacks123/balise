import { getInstanceName } from '../services/admin'
import { hitRateLimit } from '../services/limits'

type Outcome = 'received' | 'accepted' | 'declined'

const texts: Record<Outcome, (title: string) => string> = {
  received: title => `We received your request "${title}". The team will look at it soon.`,
  accepted: title => `Your request "${title}" was accepted: the team added it to its work.`,
  declined: title => `Your request "${title}" was closed without follow-up. Thank you for sending it.`
}

/**
 * Tells the person who sent a public form where their request stands. Plain text only.
 * At most 5 emails an hour to one address, so the form cannot be used to flood someone.
 */
export async function mailRequester(request: { contactEmail: string | null, title: string, formTitle: string | null }, outcome: Outcome) {
  if (!request.contactEmail) {
    return
  }
  const db = useDb()
  const { count } = await hitRateLimit(db, `intake-mail:email:${request.contactEmail}`, 60 * 60 * 1000)
  if (count > 5) {
    return
  }
  const from = request.formTitle ?? await getInstanceName(db)
  await sendMail({
    to: request.contactEmail,
    subject: `${from}: ${request.title}`,
    text: `${texts[outcome](request.title)}\n\n${from}`
  }).catch(() => console.error('[mail] intake email failed'))
}
