import * as z from 'zod'
import { locales } from './locales'

/** Push services of the browsers (Chrome, Firefox, Safari, Edge): no other host is ever called. */
const pushServiceHosts = ['fcm.googleapis.com', 'push.services.mozilla.com', 'push.apple.com', 'notify.windows.com']

export function isPushServiceUrl(url: string) {
  const { protocol, hostname } = new URL(url)
  return protocol === 'https:' && pushServiceHosts.some(host => hostname === host || hostname.endsWith(`.${host}`))
}

const pushEndpoint = z.url().max(2000).refine(isPushServiceUrl, 'Unknown push service')

/** PushSubscription.toJSON() of the browser, with the language of the texts */
export const pushSubscriptionSchema = z.object({
  endpoint: pushEndpoint,
  keys: z.object({
    // Uncompressed P-256 point: 65 bytes starting with 0x04
    p256dh: z.string().regex(/^B[\w-]{86}$/),
    auth: z.string().regex(/^[\w-]{22}$/)
  }),
  locale: z.enum(locales)
})
export type PushSubscriptionInput = z.input<typeof pushSubscriptionSchema>

export const pushUnsubscribeSchema = z.object({
  endpoint: pushEndpoint
})
