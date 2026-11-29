<script setup lang="ts">
import { AnimatePresence, motion } from 'motion-v'
import type { TaskStatus } from '#shared/schemas/tasks'

const props = defineProps<{ workspaceId: string, agents?: boolean }>()

const { t, te, locale } = useI18n()
const { entries } = useActivity(() => props.workspaceId, props.agents)

function describe(entry: typeof entries.value[number]) {
  const actor = entry.actorName ? (entry.actorIsAgent ? `${entry.actorName} (${t('common.agent')})` : entry.actorName) : t('activity.someone')
  const member = entry.memberName ?? t('activity.formerUser')
  const data = entry.data
  const role = data.role ? t(`roles.${data.role}`) : ''
  const key = `${entry.entityType}.${entry.action}`
  switch (key) {
    case 'member.removed': return entry.actorName === entry.memberName ? t('activity.member.left', { member }) : t('activity.member.removed', { actor, member })
    case 'member.role_changed': return t('activity.member.role_changed', { actor, member, role: t(`roles.${data.to}`) })
    case 'absence.created': return t('activity.absence.created', { actor, name: data.name, from: shortDate(String(data.startDate), locale.value), to: shortDate(String(data.endDate), locale.value) })
    case 'task.updated': return data.status
      ? t('activity.task.moved', { actor, ref: data.ref, status: statusMeta[data.status as TaskStatus]?.label ?? data.status })
      : t('activity.task.updated', { actor, ref: data.ref })
    default: return te(`activity.${key}`)
      ? t(`activity.${key}`, { ...data, actor, member, role })
      : `${actor} ${entry.action} ${entry.entityType}`
  }
}
</script>

<template>
  <UPageCard :title="t('activity.title')" variant="subtle" :ui="{ container: 'gap-y-0' }">
    <p v-if="!entries.length" class="text-sm text-muted">
      {{ t('activity.empty') }}
    </p>
    <AnimatePresence
      v-else
      as="ul"
      role="list"
      class="divide-y divide-default"
    >
      <motion.li
        v-for="(entry, index) in entries"
        :key="entry.id"
        v-bind="listItem(index)"
        class="flex justify-between gap-4 py-2 text-sm"
      >
        <span class="text-highlighted">{{ describe(entry) }}</span>
        <time class="text-muted shrink-0" :datetime="String(entry.createdAt)">{{ new Date(entry.createdAt).toLocaleString(locale) }}</time>
      </motion.li>
    </AnimatePresence>
  </UPageCard>
</template>
