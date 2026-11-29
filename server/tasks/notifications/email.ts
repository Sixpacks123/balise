import { collectNotificationEmails } from '../../services/notification-mail'

export default defineTask({
  meta: {
    name: 'notifications:email',
    description: 'Email the notifications set to email, and the daily or weekly digests'
  },
  async run() {
    const config = await notificationMailConfig()
    if (!config) {
      console.warn('[mail] NUXT_APP_URL is not configured, notification emails not sent')
      return { result: { sent: 0 } }
    }
    let sent = 0
    for (const mail of await collectNotificationEmails(useDb(), config)) {
      await sendMail(mail).then(() => sent++, () => console.error('[mail] notification email failed'))
    }
    return { result: { sent } }
  }
})
