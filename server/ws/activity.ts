import { subscribeMessageSchema } from '#shared/schemas/realtime'
import { getMemberRole } from '../services/access'
import { resolveSession } from '../services/sessions'
import { subscribe, unsubscribe } from './hub'

export default defineWebSocketHandler({
  upgrade(request) {
    if (!isAllowedOrigin(request.headers, appOrigins(request.url, useRuntimeConfig().appUrl))) {
      throw new Response('Cross-origin WebSocket rejected', { status: 403 })
    }
  },
  async message(peer, message) {
    const parsed = subscribeMessageSchema.safeParse(message.json())
    const { user, secure } = await getUserSession(peer)
    if (!parsed.success || !user || !secure?.sessionId || !(await resolveSession(useDb(), secure.sessionId, user.id))) {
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
