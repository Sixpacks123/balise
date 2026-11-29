import * as z from 'zod'

/** Kinds a member can tune; reminders, due dates and GitLab notices keep their own rules. */
export const tunableNotificationKinds = ['assigned', 'mentioned', 'commented', 'status_changed', 'intake_decided'] as const
export type TunableNotificationKind = typeof tunableNotificationKinds[number]

export const notificationChannels = ['app', 'email', 'none'] as const
export type NotificationChannel = typeof notificationChannels[number]

export const digestFrequencies = ['off', 'daily', 'weekly'] as const
export const emailLocales = ['en', 'fr'] as const

export const notificationFilters = ['unread', 'all', 'mentions'] as const
export type NotificationFilter = typeof notificationFilters[number]

export const notificationQuerySchema = z.object({
  filter: z.enum(notificationFilters).default('all')
})

export const markNotificationsReadSchema = z.object({
  ids: z.array(z.uuid()).max(500).optional().describe('Notifications to mark read; all of them when left out')
})

export const notificationSettingsSchema = z.object({
  digest: z.enum(digestFrequencies),
  locale: z.enum(emailLocales),
  channels: z.partialRecord(z.enum(tunableNotificationKinds), z.enum(notificationChannels))
})
export type NotificationSettingsInput = z.input<typeof notificationSettingsSchema>

export const unsubscribeQuerySchema = z.object({
  user: z.uuid(),
  token: z.string().regex(/^[\w-]{43}$/)
})

/**
 * Members mentioned in Markdown, as `@email`: the form the editor inserts, the API and the MCP read.
 * Also read once the Markdown went through the editor again: escaped (`@first\_last@x.io`) or linked (`@[a@x.io](mailto:a@x.io)`).
 * Emails are lowercased; the server keeps only members who can see the task.
 */
export function parseMentions(text: string) {
  const plain = text.replace(/\\([\\`*_[\]~])/g, '$1').replace(/@\[([^\]]+)\]\(mailto:[^)]*\)/g, '@$1')
  const emails = plain.matchAll(/(?<![\w.+-])@([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g)
  return [...new Set([...emails].map(match => match[1]!.toLowerCase().replace(/\.+$/, '')))]
}

export const followTaskSchema = z.object({
  following: z.boolean()
})
