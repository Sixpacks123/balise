function base64url(buffer: ArrayBuffer) {
  return btoa(String.fromCharCode(...new Uint8Array(buffer))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

/** Web Push on this browser: its subscription is tied to the current session. */
export function usePush() {
  const { locale } = useI18n()
  const { data, refresh } = useFetch('/api/me/push', { key: 'my-push' })
  const supported = ref(false)
  const denied = ref(false)
  const endpoint = ref<string | null>(null)

  onMounted(async () => {
    supported.value = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
    if (supported.value) {
      denied.value = Notification.permission === 'denied'
      endpoint.value = (await (await navigator.serviceWorker.ready).pushManager.getSubscription())?.endpoint ?? null
    }
  })

  const available = computed(() => supported.value && !!data.value?.publicKey)
  const enabled = computed(() => !!endpoint.value && data.value?.subscription?.endpoint === endpoint.value)

  /** The subscription of the browser, renewed when it was made with other VAPID keys */
  async function subscribe(publicKey: string) {
    const { pushManager } = await navigator.serviceWorker.ready
    const current = await pushManager.getSubscription()
    const key = current?.options.applicationServerKey
    if (current && key && base64url(key) === publicKey) {
      return current
    }
    await current?.unsubscribe()
    return pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey })
  }

  async function save(publicKey: string) {
    const subscription = await subscribe(publicKey)
    await $fetch('/api/me/push', { method: 'POST', body: { ...subscription.toJSON(), locale: locale.value } })
    endpoint.value = subscription.endpoint
    await refresh()
  }

  async function enable() {
    const publicKey = data.value?.publicKey
    if (!publicKey) {
      return
    }
    if (await Notification.requestPermission() !== 'granted') {
      denied.value = Notification.permission === 'denied'
      return
    }
    await save(publicKey)
  }

  async function disable() {
    const subscription = await (await navigator.serviceWorker.ready).pushManager.getSubscription()
    if (subscription) {
      await $fetch('/api/me/push', { method: 'DELETE', body: { endpoint: subscription.endpoint } })
      await subscription.unsubscribe()
    }
    endpoint.value = null
    await refresh()
  }

  /** Keeps an enabled subscription in step with the language of the interface and the VAPID keys. */
  async function sync() {
    const publicKey = data.value?.publicKey
    const saved = data.value?.subscription
    if (!publicKey || !saved || !supported.value || Notification.permission !== 'granted') {
      return
    }
    const current = await (await navigator.serviceWorker.ready).pushManager.getSubscription()
    const key = current?.options.applicationServerKey
    if (current?.endpoint !== saved.endpoint || !key || base64url(key) !== publicKey || saved.locale !== locale.value) {
      await save(publicKey)
    }
  }

  return { available, denied, enabled, enable, disable, sync }
}

/** Mounted once in the layout */
export function usePushSync() {
  const { locale } = useI18n()
  const { sync } = usePush()

  function run() {
    sync().catch(error => console.error('[push] cannot sync the subscription', error))
  }

  onMounted(run)
  watch(locale, run)
}
