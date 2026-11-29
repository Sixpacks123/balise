<script setup lang="ts">
import type { ApprovalStatus } from '#shared/schemas/approvals'

defineProps<{ approval: ApprovalStatus }>()

const { t } = useI18n()
const meta: Partial<Record<ApprovalStatus, { icon: string, color: 'warning' | 'success' | 'error' }>> = {
  pending: { icon: 'i-lucide-stamp', color: 'warning' },
  approved: { icon: 'i-lucide-badge-check', color: 'success' },
  rejected: { icon: 'i-lucide-badge-x', color: 'error' }
}
</script>

<template>
  <UBadge
    v-if="meta[approval]"
    :icon="meta[approval]!.icon"
    :color="meta[approval]!.color"
    :title="t(`approvals.status.${approval}`)"
    :aria-label="t(`approvals.status.${approval}`)"
    variant="soft"
    size="sm"
    class="rounded-full"
  />
</template>
