<script setup lang="ts">
const props = defineProps<{ overview: Overview }>()

const today = new Date().toISOString().slice(0, 10)
const inAWeek = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)

const stats = computed(() => {
  const open = props.overview.openTasks
  const done = props.overview.completedPerWeek.reduce((sum, week) => sum + week.count, 0)
  return [
    { title: 'Open tasks', icon: 'i-lucide-list-todo', value: open.length },
    { title: 'Due this week', icon: 'i-lucide-calendar-clock', value: open.filter(task => task.dueDate && task.dueDate >= today && task.dueDate <= inAWeek).length },
    { title: 'Overdue', icon: 'i-lucide-triangle-alert', value: open.filter(task => task.dueDate && task.dueDate < today).length },
    { title: 'Done in 8 weeks', icon: 'i-lucide-circle-check', value: done }
  ]
})
</script>

<template>
  <UPageGrid class="lg:grid-cols-4 gap-4 sm:gap-6 lg:gap-px">
    <UPageCard
      v-for="stat in stats"
      :key="stat.title"
      :icon="stat.icon"
      :title="stat.title"
      variant="subtle"
      :ui="{
        container: 'gap-y-1.5',
        wrapper: 'items-start',
        leading: 'p-2.5 rounded-full bg-primary/10 ring ring-inset ring-primary/25 flex-col',
        title: 'font-normal text-muted text-xs uppercase'
      }"
      class="lg:rounded-none first:rounded-l-lg last:rounded-r-lg"
    >
      <span class="text-2xl font-semibold text-highlighted">{{ stat.value }}</span>
    </UPageCard>
  </UPageGrid>
</template>
