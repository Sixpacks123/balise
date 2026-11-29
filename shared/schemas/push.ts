import * as z from 'zod'

export const locales = ['en', 'fr'] as const
export type Locale = typeof locales[number]

const pushEndpoint = z.url({ protocol: /^https$/ }).max(2000)
const base64url = z.string().regex(/^[\w-]+$/).max(200)

/** PushSubscription.toJSON() of the browser, with the language of the texts */
export const pushSubscriptionSchema = z.object({
  endpoint: pushEndpoint,
  keys: z.object({
    p256dh: base64url,
    auth: base64url
  }),
  locale: z.enum(locales)
})
export type PushSubscriptionInput = z.input<typeof pushSubscriptionSchema>

export const pushUnsubscribeSchema = z.object({
  endpoint: pushEndpoint
})
