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
  const enabled = computed(() => !!endpoint.value && !!data.value?.endpoints.includes(endpoint.value))

  async function enable() {
    if (await Notification.requestPermission() !== 'granted') {
      denied.value = Notification.permission === 'denied'
      return
    }
    const { pushManager } = await navigator.serviceWorker.ready
    const subscription = await pushManager.getSubscription() ?? await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: data.value!.publicKey! })
    await $fetch('/api/me/push', { method: 'POST', body: { ...subscription.toJSON(), locale: locale.value } })
    endpoint.value = subscription.endpoint
    await refresh()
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

  return { available, denied, enabled, enable, disable }
}
