<script setup lang="ts">
import { auditActions, type AuditAction } from '#shared/schemas/admin'

const { t, locale } = useI18n()
const action = ref<AuditAction | 'all'>('all')
const filters = computed(() => ({ action: action.value === 'all' ? undefined : action.value }))
const { entries, hasMore, loadMore } = useAuditLog(filters)

const actionItems = computed(() => [{ label: t('admin.audit.allActions'), value: 'all' }, ...auditActions.map(value => ({ label: value, value }))])

function details(entry: typeof entries.value[number]) {
  return Object.entries(entry.data).map(([key, value]) => `${key}: ${String(value)}`).join(' · ')
}
</script>

<template>
  <div>
    <UPageCard
      :title="t('admin.nav.audit')"
      :description="t('admin.audit.description')"
      variant="naked"
      orientation="horizontal"
      class="mb-4"
    >
      <USelect v-model="action" :items="actionItems" class="w-64 lg:ms-auto" />
    </UPageCard>

    <UPageCard variant="subtle" :ui="{ container: 'p-0 sm:p-0 gap-y-0', wrapper: 'items-stretch' }">
      <p v-if="!entries.length" class="p-4 text-sm text-muted">
        {{ t('admin.audit.empty') }}
      </p>
      <ul v-else role="list" class="divide-y divide-default">
        <li v-for="entry in entries" :key="entry.id" class="py-3 px-4 sm:px-6 text-sm">
          <div class="flex justify-between gap-3">
            <p>
              <span class="font-mono text-highlighted">{{ entry.action }}</span>
              <span class="text-muted"> {{ t('admin.audit.by', { name: entry.actorName ?? (entry.actorId ? t('admin.audit.deletedUser') : t('admin.audit.anonymous')) }) }}</span>
            </p>
            <span class="text-muted shrink-0">{{ new Date(entry.createdAt).toLocaleString(locale) }}</span>
          </div>
          <p class="text-muted truncate">
            {{ [entry.targetType && `${entry.targetType} ${entry.targetId}`, details(entry), entry.ip].filter(Boolean).join(' · ') }}
          </p>
        </li>
      </ul>
    </UPageCard>

    <div v-if="hasMore" class="flex justify-center mt-4">
      <UButton
        :label="t('admin.audit.loadMore')"
        icon="i-lucide-chevrons-down"
        color="neutral"
        variant="outline"
        @click="loadMore"
      />
    </div>
  </div>
</template>
