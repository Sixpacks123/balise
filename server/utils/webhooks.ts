import { deriveSecret } from 'nuxt/server'
import type { WebhookConfig } from '../services/webhooks'

export async function webhookConfig(): Promise<WebhookConfig> {
  return {
    key: await deriveSecret('balise:webhook'),
    allowedHosts: useRuntimeConfig().webhookAllowedHosts.split(',').map(host => host.trim().toLowerCase()).filter(Boolean)
  }
}
