import type { MilestoneItem, ReleaseItem } from '~/composables/usePlanning'

export type RoadmapEntry
  = | { kind: 'milestone', item: MilestoneItem, date: string | null, done: boolean }
    | { kind: 'release', item: ReleaseItem, date: string | null, done: boolean }

export function roadmapEntries(milestones: MilestoneItem[], releases: ReleaseItem[]): RoadmapEntry[] {
  return [
    ...milestones.map(item => ({ kind: 'milestone' as const, item, date: item.targetDate, done: !!item.closedAt })),
    ...releases.map(item => ({ kind: 'release' as const, item, date: item.targetDate, done: !!item.releasedAt }))
  ].sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999'))
}

export const roadmapKindMeta = {
  milestone: { icon: 'i-lucide-flag', color: 'info', iconClass: 'text-info' },
  release: { icon: 'i-lucide-rocket', color: 'secondary', iconClass: 'text-secondary' }
} as const

export const healthMeta = {
  on_track: { icon: 'i-lucide-circle-check', color: 'success' },
  needs_attention: { icon: 'i-lucide-circle-alert', color: 'warning' },
  at_risk: { icon: 'i-lucide-triangle-alert', color: 'error' }
} as const
