import { createSharedComposable, useWebSocket } from '@vueuse/core'
import type { ActivityEvent, ServerMessage } from '#shared/schemas/realtime'

const _useRealtime = () => {
  const { current } = useWorkspaces()
  const listeners = new Set<(events: ActivityEvent[]) => void>()
  const pending: ActivityEvent[] = []
  let timer: ReturnType<typeof setTimeout> | undefined

  /** A bulk change sends one event per task: handed over together, each list reloads once. */
  function deliver() {
    timer = undefined
    const events = pending.splice(0)
    listeners.forEach(listener => listener(events))
  }

  const url = import.meta.client ? `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/_ws` : undefined

  const { send } = useWebSocket(url, {
    immediate: import.meta.client,
    autoReconnect: { delay: 2000 },
    onConnected: subscribe,
    onMessage(_, message) {
      const data = JSON.parse(message.data) as ServerMessage
      if (data.type === 'activity' && data.workspaceId === current.value?.id) {
        pending.push(data.event)
        timer ??= setTimeout(deliver, 50)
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

/** Calls `reload` once for the events received together, when at least one of them matches. */
export function useActivityEvents(matches: (event: ActivityEvent) => unknown, reload: () => unknown) {
  const { listeners } = useRealtimeConnection()
  const listener = (events: ActivityEvent[]) => events.some(matches) && reload()
  listeners.add(listener)
  onScopeDispose(() => listeners.delete(listener))
}
