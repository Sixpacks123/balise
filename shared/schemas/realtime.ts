import * as z from 'zod'

export const subscribeMessageSchema = z.object({
  type: z.literal('subscribe'),
  workspaceId: z.uuid()
})

export type ActivityEvent = {
  id: string
  entityType: string
  entityId: string
  action: string
  actorId: string | null
  createdAt: string
}

export type ServerMessage
  = | { type: 'subscribed', workspaceId: string }
    | { type: 'activity', workspaceId: string, event: ActivityEvent }
    | { type: 'error', message: string }
