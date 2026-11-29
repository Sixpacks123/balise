<script setup lang="ts">
defineOptions({ inheritAttrs: false })

const props = defineProps<{ project: ProjectItem, tasks: TaskItem[] }>()
const emit = defineEmits<{ open: [task: TaskItem] }>()

const { t, d, locale } = useI18n()
const { meetings } = useMeetings(() => props.project.id)
const month = ref(new Date(new Date().getFullYear(), new Date().getMonth(), 1))
const title = computed(() => month.value.toLocaleDateString(locale.value, { month: 'long', year: 'numeric' }))
const today = localDay()

function iso(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

const weekdays = computed(() => Array.from({ length: 7 }, (_, i) => new Date(2024, 0, i + 1).toLocaleDateString(locale.value, { weekday: 'short' })))

const days = computed(() => {
  const first = month.value
  const offset = (first.getDay() + 6) % 7
  const start = new Date(first.getFullYear(), first.getMonth(), 1 - offset)
  return Array.from({ length: 42 }, (_, i) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
    const key = iso(date)
    return {
      key,
      day: date.getDate(),
      inMonth: date.getMonth() === first.getMonth(),
      tasks: props.tasks.filter(task => task.dueDate === key),
      meetings: meetings.value.filter(meeting => iso(new Date(meeting.startsAt)) === key)
    }
  })
})

const undated = computed(() => props.tasks.filter(task => !task.dueDate && !['done', 'canceled'].includes(task.status)).length)

function shift(delta: number) {
  month.value = new Date(month.value.getFullYear(), month.value.getMonth() + delta, 1)
}
</script>

<template>
  <div class="space-y-3">
    <div class="flex items-center justify-between">
      <div class="flex items-center gap-1">
        <UButton
          icon="i-lucide-chevron-left"
          color="neutral"
          variant="ghost"
          :aria-label="t('planning.previousMonth')"
          @click="shift(-1)"
        />
        <UButton
          icon="i-lucide-chevron-right"
          color="neutral"
          variant="ghost"
          :aria-label="t('planning.nextMonth')"
          @click="shift(1)"
        />
        <h2 class="text-highlighted font-medium capitalize ml-1">
          {{ title }}
        </h2>
      </div>
      <p class="text-sm text-muted">
        {{ t('planning.undated', { count: undated }, undated) }}
      </p>
    </div>

    <div class="grid grid-cols-7 gap-px rounded-md overflow-hidden border border-default bg-(--ui-border)">
      <div v-for="weekday in weekdays" :key="weekday" class="bg-elevated/50 px-2 py-1 text-xs text-muted capitalize">
        {{ weekday }}
      </div>
      <div
        v-for="day in days"
        :key="day.key"
        class="bg-default min-h-24 p-1 space-y-1"
        :class="{ 'opacity-50': !day.inMonth }"
      >
        <p class="text-xs px-1" :class="day.key === today ? 'text-primary font-semibold' : 'text-muted'">
          {{ day.day }}
        </p>
        <UButton
          v-for="meeting in day.meetings"
          :key="meeting.id"
          :label="`${d(new Date(meeting.startsAt), { hour: '2-digit', minute: '2-digit' })} ${meeting.title}`"
          icon="i-lucide-users-round"
          size="xs"
          color="secondary"
          variant="subtle"
          block
          class="justify-start truncate"
          :to="`/projects/${project.key}/meetings?meeting=${meeting.id}`"
        />
        <UButton
          v-for="task in day.tasks"
          :key="task.id"
          :label="`${task.ref} ${task.title}`"
          :icon="statusMeta[task.status].icon"
          size="xs"
          :color="statusMeta[task.status].color"
          variant="soft"
          block
          class="justify-start truncate"
          @click="emit('open', task)"
        />
      </div>
    </div>
  </div>
</template>
