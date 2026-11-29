<script setup lang="ts">
defineProps<{ approvals: Overview['approvals'] }>()
const emit = defineEmits<{ open: [workspaceId: string, path: string] }>()
const { t, d } = useI18n()
</script>

<template>
  <UPageCard
    :title="t('home.approvals.title')"
    :description="t('home.approvals.description')"
    icon="i-lucide-stamp"
    variant="subtle"
    :ui="{ container: 'gap-y-3' }"
  >
    <ul role="list" class="divide-y divide-default">
      <li v-for="approval in approvals" :key="approval.id">
        <button type="button" class="w-full py-2 text-start text-sm" @click="emit('open', approval.workspaceId, taskPath(approval.ref))">
          <span class="flex items-center gap-2">
            <span class="shrink-0 text-muted">{{ approval.ref }}</span>
            <span class="truncate font-medium text-highlighted">{{ approval.title }}</span>
          </span>
          <span class="block text-xs text-dimmed">
            {{ t('home.approvals.from', { name: approval.requesterName ?? t('activity.formerUser'), date: d(new Date(approval.createdAt), { dateStyle: 'medium' }) }) }} · {{ approval.workspaceName }}
          </span>
        </button>
      </li>
    </ul>
  </UPageCard>
</template>
