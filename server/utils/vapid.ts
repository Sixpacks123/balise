import { vapidAuthorization, type VapidConfig } from '../services/web-push'

let vapid: VapidConfig | null | undefined

/** The VAPID keys, or null when push is not configured or the keys cannot sign. */
export function useVapid() {
  if (vapid === undefined) {
    const { publicKey, privateKey, subject } = useRuntimeConfig().vapid
    vapid = publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null
    if (vapid) {
      try {
        vapidAuthorization('https://fcm.googleapis.com', vapid)
      } catch (error) {
        console.error('[push] the VAPID keys cannot sign, push is disabled:', (error as { message?: string }).message)
        vapid = null
      }
    }
  }
  return vapid
}
