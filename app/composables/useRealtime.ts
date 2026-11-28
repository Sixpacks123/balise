import { createSharedComposable, useWebSocket } from '@vueuse/core'
import type { ActivityEvent, ServerMessage } from '#shared/schemas/realtime'

const _useRealtime = () => {
  const { current } = useWorkspaces()
  const listeners = new Set<(event: ActivityEvent) => void>()
  const url = import.meta.client ? `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/_ws` : undefined

  const { send } = useWebSocket(url, {
    immediate: import.meta.client,
    autoReconnect: { delay: 2000 },
    onConnected: subscribe,
    onMessage(_, message) {
      const data = JSON.parse(message.data) as ServerMessage
      if (data.type === 'activity' && data.workspaceId === current.value?.id) {
        listeners.forEach(listener => listener(data.event))
      }
    }
  })

  function subscribe() {
    if (current.value) {
      send(JSON.stringify({ type: 'subscribe', workspaceId: current.value.id }))
    }
  }

  watch(() => current.value?.id, subscribe)

  return { listeners }
}

const useRealtimeConnection = createSharedComposable(_useRealtime)

export function useActivityEvents(listener: (event: ActivityEvent) => void) {
  const { listeners } = useRealtimeConnection()
  listeners.add(listener)
  onScopeDispose(() => listeners.delete(listener))
}
