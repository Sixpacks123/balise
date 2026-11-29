import { sendPendingPushes } from '../../services/push'

export default defineTask({
  meta: {
    name: 'push:send',
    description: 'Send new notifications to the browsers subscribed to Web Push'
  },
  async run() {
    const vapid = useRuntimeConfig().vapid
    if (!vapid.publicKey || !vapid.privateKey || !vapid.subject) {
      return { result: { sent: 0, failed: 0 } }
    }
    return { result: await sendPendingPushes(useDb(), vapid) }
  }
})
