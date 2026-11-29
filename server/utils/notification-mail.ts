import { deriveSecret } from 'nuxt/server'
import { getInstanceName } from '../services/admin'
import type { MailConfig } from '../services/notification-mail'

export function unsubscribeKey() {
  return deriveSecret('balise:unsubscribe')
}

export async function notificationMailConfig(): Promise<MailConfig | null> {
  const { appUrl } = useRuntimeConfig()
  if (!appUrl) {
    return null
  }
  return { appUrl, unsubscribeKey: await unsubscribeKey(), instanceName: await getInstanceName(useDb()) }
}
