<script setup lang="ts">
import { AnimatePresence, motion } from 'motion-v'

const props = defineProps<{ tasks: Overview['openTasks'] }>()
const emit = defineEmits<{ open: [workspaceId: string, path: string] }>()

const { t, locale } = useI18n()

const today = new Date().toISOString().slice(0, 10)
const inAWeek = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)

const groups = computed(() => [
  { id: 'overdue', label: t('home.tasks.overdue'), tasks: props.tasks.filter(task => task.dueDate && task.dueDate < today) },
  { id: 'nextWeek', label: t('home.tasks.nextWeek'), tasks: props.tasks.filter(task => task.dueDate && task.dueDate >= today && task.dueDate <= inAWeek) },
  { id: 'later', label: t('home.tasks.later'), tasks: props.tasks.filter(task => task.dueDate && task.dueDate > inAWeek) },
  { id: 'noDate', label: t('home.tasks.noDate'), tasks: props.tasks.filter(task => !task.dueDate) }
].filter(group => group.tasks.length))
</script>

<template>
  <UPageCard
    :title="t('home.tasks.title')"
    :description="t('home.tasks.description')"
    variant="subtle"
    :ui="{ container: 'gap-y-4' }"
  >
    <p v-if="!tasks.length" class="text-sm text-muted">
      {{ t('home.tasks.empty') }}
    </p>
    <section v-for="group in groups" :key="group.id" class="space-y-1">
      <h3 class="flex items-center gap-2 text-xs font-medium text-muted uppercase">
        {{ group.label }}
        <UBadge
          :label="String(group.tasks.length)"
          :color="group.id === 'overdue' ? 'error' : 'neutral'"
          variant="subtle"
          size="sm"
        />
      </h3>
      <AnimatePresence as="ul" role="list" class="divide-y divide-default">
        <motion.li v-for="(task, index) in group.tasks" :key="task.id" v-bind="listItem(index)">
          <button
            type="button"
            class="flex w-full items-center gap-3 rounded-md px-1 py-2 text-start text-sm hover:bg-elevated/50"
            @click="emit('open', task.workspaceId, taskPath(task.ref))"
          >
            <UIcon :name="statusMeta[task.status].icon" class="size-4 shrink-0 text-muted" />
            <span class="shrink-0 text-muted">{{ task.ref }}</span>
            <span class="flex-1 truncate text-highlighted">{{ task.title }}</span>
            <UIcon v-if="task.priority === 'urgent' || task.priority === 'high'" :name="priorityMeta[task.priority].icon" class="size-4 shrink-0 text-muted" />
            <span class="hidden shrink-0 text-xs text-dimmed sm:inline">{{ task.workspaceName }}</span>
            <span v-if="task.dueDate" class="shrink-0 text-xs" :class="task.dueDate < today ? 'text-error' : 'text-muted'">{{ shortDate(task.dueDate, locale) }}</span>
          </button>
        </motion.li>
      </AnimatePresence>
    </section>
  </UPageCard>
</template>
