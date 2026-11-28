import { subscribeMessageSchema } from '#shared/schemas/realtime'
import { getMemberRole } from '../services/access'
import { subscribe, unsubscribe } from './hub'

export default defineWebSocketHandler({
  async message(peer, message) {
    const parsed = subscribeMessageSchema.safeParse(message.json())
    const { user } = await getUserSession(peer)
    if (!parsed.success || !user) {
      peer.send(JSON.stringify({ type: 'error', message: 'Invalid message or session' }))
      return
    }
    const role = await getMemberRole(useDb(), parsed.data.workspaceId, user.id)
    if (!role) {
      peer.send(JSON.stringify({ type: 'error', message: 'Workspace not found' }))
      return
    }
    subscribe(peer, { userId: user.id, workspaceId: parsed.data.workspaceId })
  },
  close(peer) {
    unsubscribe(peer)
  }
})
