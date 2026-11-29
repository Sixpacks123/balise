import { sendDueDeliveries } from '../../services/webhooks'
import { queueWebhookDeliveries } from '../../v1/webhook-events'

export default defineTask({
  meta: {
    name: 'webhooks:deliver',
    description: 'Turn new activity into webhook deliveries and send the due ones, retrying failures'
  },
  async run() {
    const db = useDb()
    const queued = await queueWebhookDeliveries(db)
    const sent = await sendDueDeliveries(db, await webhookConfig())
    return { result: { queued, ...sent } }
  }
})
