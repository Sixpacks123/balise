type Color = 'success' | 'error' | 'warning' | 'info' | 'neutral'

export const gitlabStateColors: Record<string, Color> = {
  opened: 'info', merged: 'success', closed: 'neutral', success: 'success', failed: 'error', running: 'warning', pending: 'warning', canceled: 'neutral', deleted: 'neutral'
}

const pipelineIcons: Record<string, string> = {
  success: 'i-lucide-circle-check', failed: 'i-lucide-circle-x', running: 'i-lucide-loader-circle', pending: 'i-lucide-clock', created: 'i-lucide-clock',
  waiting_for_resource: 'i-lucide-clock', preparing: 'i-lucide-clock', scheduled: 'i-lucide-clock', manual: 'i-lucide-hand', canceled: 'i-lucide-circle-slash', skipped: 'i-lucide-circle-slash'
}

const pipelineColors: Record<string, string> = { success: 'text-success', failed: 'text-error', running: 'text-info' }

export function pipelineIcon(status: string) {
  return { name: pipelineIcons[status] ?? 'i-lucide-workflow', class: ['size-4', pipelineColors[status] ?? 'text-muted'] }
}

/** Merge statuses worth showing; the others (checking, draft, not open…) say nothing more than the state. */
export const mergeStatusColors: Record<string, Color> = {
  mergeable: 'success', conflict: 'error', need_rebase: 'warning', ci_must_pass: 'warning', ci_still_running: 'warning',
  discussions_not_resolved: 'warning', not_approved: 'warning', requested_changes: 'warning', blocked_status: 'warning'
}

export const gitlabKindIcons = {
  issue: 'i-lucide-circle-dot', merge_request: 'i-lucide-git-pull-request', pipeline: 'i-lucide-workflow', tag: 'i-lucide-tag', release: 'i-lucide-package', commit: 'i-lucide-git-commit-horizontal'
} as const

export function gitlabRef(item: { kind: keyof typeof gitlabKindIcons, externalId: string }) {
  return { issue: `#${item.externalId}`, merge_request: `!${item.externalId}`, pipeline: `#${item.externalId}`, tag: item.externalId, release: item.externalId, commit: item.externalId.slice(0, 8) }[item.kind]
}

/** State of a merge request as GitLab shows it: an open draft reads as draft. */
export function mergeRequestState(item: { state: string, draft: boolean }) {
  return item.state === 'opened' && item.draft ? 'draft' : item.state
}

/** An open merge request waiting longer than this deserves attention. */
export const staleMergeRequestDays = 7

export function daysSince(date: string | Date, now = Date.now()) {
  return Math.floor((now - new Date(date).getTime()) / 86_400_000)
}
