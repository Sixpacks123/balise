import type { Peer } from 'crossws'
import { describe, expect, it, vi } from 'vitest'
import { workspaceChannel } from '../services/activity'
import { subscribe, unsubscribe } from './hub'

const handlers = new Map<string, (payload: string) => void>()
const unlisten = vi.fn(async () => {})
vi.stubGlobal('usePgClient', () => ({
  listen: async (channel: string, handler: (payload: string) => void) => {
    handlers.set(channel, handler)
    return { unlisten }
  }
}))

function fakePeer() {
  const messages: { type: string, event?: { action: string } }[] = []
  const peer = { send: (data: string) => messages.push(JSON.parse(data)) } as unknown as Peer
  return { peer, messages }
}

function emit(workspaceId: string, event: object) {
  handlers.get(workspaceChannel(workspaceId))!(JSON.stringify(event))
}

describe('realtime hub', () => {
  it('relays an event to the subscribers of its workspace only', () => {
    const ana = fakePeer()
    const bob = fakePeer()
    subscribe(ana.peer, { userId: 'ana', workspaceId: 'w1' })
    subscribe(bob.peer, { userId: 'bob', workspaceId: 'w2' })

    emit('w1', { entityType: 'task', entityId: 't1', action: 'created' })

    expect(ana.messages.map(m => m.type)).toEqual(['subscribed', 'activity'])
    expect(bob.messages.map(m => m.type)).toEqual(['subscribed'])
    unsubscribe(ana.peer)
    unsubscribe(bob.peer)
  })

  it('stops relaying to a member removed from the workspace', () => {
    const ana = fakePeer()
    subscribe(ana.peer, { userId: 'ana', workspaceId: 'w3' })

    emit('w3', { entityType: 'member', entityId: 'ana', action: 'removed' })
    emit('w3', { entityType: 'task', entityId: 't1', action: 'created' })

    expect(ana.messages.map(m => m.event?.action ?? m.type)).toEqual(['subscribed', 'removed'])
  })

  it('moves a peer to the new workspace and stops listening to a workspace nobody follows', async () => {
    const ana = fakePeer()
    subscribe(ana.peer, { userId: 'ana', workspaceId: 'w4' })
    subscribe(ana.peer, { userId: 'ana', workspaceId: 'w5' })
    await vi.waitFor(() => expect(unlisten).toHaveBeenCalled())

    emit('w5', { entityType: 'task', entityId: 't1', action: 'created' })
    expect(ana.messages.filter(m => m.type === 'activity')).toHaveLength(1)
    unsubscribe(ana.peer)
  })
})
