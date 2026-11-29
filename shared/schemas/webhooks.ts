import * as z from 'zod'

export const webhookEvents = ['task.created', 'task.updated', 'task.done', 'task.deleted', 'task.restored', 'comment.created', 'release.released'] as const
export type WebhookEvent = typeof webhookEvents[number]

const webhookUrl = z.url({ protocol: /^https?$/ }).max(2000)

export const createWebhookSchema = z.object({
  name: z.string().trim().min(1).max(100),
  url: webhookUrl,
  events: z.array(z.enum(webhookEvents)).min(1),
  projectIds: z.array(z.uuid()).max(500).default([])
})
export type CreateWebhookInput = z.input<typeof createWebhookSchema>

export const updateWebhookSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  url: webhookUrl.optional(),
  events: z.array(z.enum(webhookEvents)).min(1).optional(),
  projectIds: z.array(z.uuid()).max(500).optional(),
  enabled: z.boolean().optional()
})
export type UpdateWebhookInput = z.input<typeof updateWebhookSchema>

export const webhookParamsSchema = z.object({
  workspaceId: z.uuid(),
  webhookId: z.uuid()
})

export const webhookDeliveryParamsSchema = webhookParamsSchema.extend({
  deliveryId: z.uuid()
})
