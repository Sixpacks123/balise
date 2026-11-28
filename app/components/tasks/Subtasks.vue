<script setup lang="ts">
import type { CreateTaskInput } from '#shared/schemas/tasks'

const props = defineProps<{ task: TaskItem, tasks: TaskItem[] }>()
const emit = defineEmits<{ create: [defaults: Partial<CreateTaskInput>] }>()

const { canEdit } = usePermissions()
const { t } = useI18n()
const subtasks = computed(() => props.tasks.filter(task => task.parentId === props.task.id))
const done = computed(() => subtasks.value.filter(task => task.status === 'done').length)
</script>

<template>
  <section class="space-y-2">
    <div class="flex items-center justify-between">
      <h2 class="font-display text-lg font-semibold text-highlighted">
        {{ t('tasks.subtasks.title') }}
        <span v-if="subtasks.length" class="text-muted font-normal">{{ done }}/{{ subtasks.length }}</span>
      </h2>
      <UButton
        v-if="canEdit"
        :label="t('tasks.subtasks.add')"
        icon="i-lucide-plus"
        size="xs"
        color="neutral"
        variant="ghost"
        @click="emit('create', { parentId: task.id, milestoneId: task.milestoneId, cycleId: task.cycleId })"
      />
    </div>
    <p v-if="!subtasks.length" class="text-sm text-muted">
      {{ t('tasks.subtasks.empty') }}
    </p>
    <ul v-else role="list" class="divide-y divide-default rounded-md border border-default">
      <li v-for="subtask in subtasks" :key="subtask.id">
        <NuxtLink :to="taskPath(subtask.ref)" class="flex items-center gap-2 px-3 py-2 text-sm hover:bg-elevated/50">
          <UIcon :name="statusMeta[subtask.status].icon" class="size-4 shrink-0" :class="statusMeta[subtask.status].iconClass" />
          <span class="text-muted shrink-0">{{ subtask.ref }}</span>
          <span class="truncate" :class="{ 'line-through text-muted': subtask.status === 'done' || subtask.status === 'canceled' }">{{ subtask.title }}</span>
        </NuxtLink>
      </li>
    </ul>
  </section>
</template>
