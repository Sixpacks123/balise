import type { NotificationItem } from '~/composables/useNotifications'

export const notificationIcons: Record<NotificationItem['kind'], string> = {
  due: 'i-lucide-calendar-clock',
  reminder: 'i-lucide-alarm-clock',
  review_requested: 'i-lucide-git-pull-request',
  pipeline_failed: 'i-lucide-circle-x',
  agent_submitted: 'i-lucide-bot',
  approval_requested: 'i-lucide-stamp',
  approval_decided: 'i-lucide-badge-check',
  webhook_disabled: 'i-lucide-webhook-off',
  assigned: 'i-lucide-user-check',
  mentioned: 'i-lucide-at-sign',
  commented: 'i-lucide-message-square',
  status_changed: 'i-lucide-circle-dot',
  intake_decided: 'i-lucide-inbox'
}

export function notificationHeading(notification: NotificationItem) {
  if (notification.webhook) {
    return notification.webhook
  }
  if (notification.mergeRequest) {
    return `${notification.mergeRequest.projectKey} !${notification.mergeRequest.iid} ${notification.mergeRequest.title}`
  }
  return notification.ref ? `${notification.ref} ${notification.title}` : notification.intake?.title ?? ''
}

/** The webhook settings, the merge request, the task, or the requests of its author for an intake request without a task. */
export function notificationTarget(notification: NotificationItem) {
  if (notification.webhook) {
    return '/settings/webhooks'
  }
  if (notification.mergeRequest) {
    return notification.mergeRequest.url
  }
  return notification.ref ? taskPath(notification.ref) : '/tasks?tab=requests'
}
