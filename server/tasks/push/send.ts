import { sendPendingPushes } from '../../services/push'

export default defineTask({
  meta: {
    name: 'push:send',
    description: 'Send new notifications to the browsers subscribed to Web Push'
  },
  async run() {
    const vapid = useVapid()
    return { result: vapid ? await sendPendingPushes(useDb(), vapid) : { sent: 0, failed: 0 } }
  }
})
