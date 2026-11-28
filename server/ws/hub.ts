import type { Peer } from 'crossws'
import type { ActivityEvent, ServerMessage } from '#shared/schemas/realtime'
import { workspaceChannel } from '../services/activity'

type Subscription = { userId: string, workspaceId: string }

const subscriptions = new Map<Peer, Subscription>()
const listeners = new Map<string, Promise<{ unlisten: () => Promise<void> }>>()

function send(peer: Peer, message: ServerMessage) {
  peer.send(JSON.stringify(message))
}

function dispatch(workspaceId: string, payload: string) {
  const event = JSON.parse(payload) as ActivityEvent
  for (const [peer, subscription] of subscriptions) {
    if (subscription.workspaceId !== workspaceId) {
      continue
    }
    send(peer, { type: 'activity', workspaceId, event })
    if (event.entityType === 'member' && event.action === 'removed' && event.entityId === subscription.userId) {
      unsubscribe(peer)
    }
  }
}

export function subscribe(peer: Peer, subscription: Subscription) {
  unsubscribe(peer)
  subscriptions.set(peer, subscription)
  const { workspaceId } = subscription
  if (!listeners.has(workspaceId)) {
    listeners.set(workspaceId, usePgClient().listen(workspaceChannel(workspaceId), payload => dispatch(workspaceId, payload)))
  }
  send(peer, { type: 'subscribed', workspaceId })
}

export function unsubscribe(peer: Peer) {
  const subscription = subscriptions.get(peer)
  if (!subscription) {
    return
  }
  subscriptions.delete(peer)
  const { workspaceId } = subscription
  const stillUsed = [...subscriptions.values()].some(s => s.workspaceId === workspaceId)
  const listener = listeners.get(workspaceId)
  if (!stillUsed && listener) {
    listeners.delete(workspaceId)
    listener.then(l => l.unlisten())
  }
}
