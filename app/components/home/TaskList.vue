<script setup lang="ts">
const props = defineProps<{ tasks: Overview['openTasks'] }>()
const emit = defineEmits<{ open: [workspaceId: string, path: string] }>()

const today = new Date().toISOString().slice(0, 10)
const inAWeek = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)

const groups = computed(() => [
  { label: 'Overdue', tasks: props.tasks.filter(task => task.dueDate && task.dueDate < today) },
  { label: 'Next 7 days', tasks: props.tasks.filter(task => task.dueDate && task.dueDate >= today && task.dueDate <= inAWeek) },
  { label: 'Later', tasks: props.tasks.filter(task => task.dueDate && task.dueDate > inAWeek) },
  { label: 'No due date', tasks: props.tasks.filter(task => !task.dueDate) }
].filter(group => group.tasks.length))
</script>

<template>
  <UPageCard
    title="My open tasks"
    description="Assigned to me in every workspace."
    variant="subtle"
    :ui="{ container: 'gap-y-4' }"
  >
    <p v-if="!tasks.length" class="text-sm text-muted">
      Nothing left. Well done.
    </p>
    <section v-for="group in groups" :key="group.label" class="space-y-1">
      <h3 class="flex items-center gap-2 text-xs font-medium text-muted uppercase">
        {{ group.label }}
        <UBadge
          :label="String(group.tasks.length)"
          :color="group.label === 'Overdue' ? 'error' : 'neutral'"
          variant="subtle"
          size="sm"
        />
      </h3>
      <ul role="list" class="divide-y divide-default">
        <li v-for="task in group.tasks" :key="task.id">
          <button
            type="button"
            class="flex w-full items-center gap-3 rounded-md px-1 py-2 text-start text-sm hover:bg-elevated/50"
            @click="emit('open', task.workspaceId, `/projects/${task.projectKey}?task=${task.ref}`)"
          >
            <UIcon :name="statusMeta[task.status].icon" class="size-4 shrink-0 text-muted" />
            <span class="shrink-0 text-muted">{{ task.ref }}</span>
            <span class="flex-1 truncate text-highlighted">{{ task.title }}</span>
            <UIcon v-if="task.priority === 'urgent' || task.priority === 'high'" :name="priorityMeta[task.priority].icon" class="size-4 shrink-0 text-muted" />
            <span class="hidden shrink-0 text-xs text-dimmed sm:inline">{{ task.workspaceName }}</span>
            <span v-if="task.dueDate" class="shrink-0 text-xs" :class="task.dueDate < today ? 'text-error' : 'text-muted'">{{ shortDate(task.dueDate) }}</span>
          </button>
        </li>
      </ul>
    </section>
  </UPageCard>
</template>
