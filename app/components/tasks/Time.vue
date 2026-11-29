<script setup lang="ts">
import { useNow } from '@vueuse/core'
import { parseDuration } from '#shared/schemas/time'

const props = defineProps<{ task: TaskItem }>()
const emit = defineEmits<{ 'update:estimate': [minutes: number | null] }>()

const { t, locale } = useI18n()
const toast = useToast()
const { run } = useToastAction()
const { canEdit, canManage } = usePermissions()
const { user } = useUserSession()
const duration = useDuration()
const { entries, log, update, remove } = useTimeEntries(() => ({ taskId: props.task.id }))
const { timer, start, stop, cancel } = useTimer()
const now = useNow({ interval: 30000 })

const spent = computed(() => entries.value.reduce((total, entry) => total + entry.minutes, 0))
const running = computed(() => timer.value?.taskId === props.task.id)
const elapsed = computed(() => timer.value ? Math.max(0, Math.floor((now.value.getTime() - new Date(timer.value.startedAt).getTime()) / 60000)) : 0)

const estimate = ref('')
watch(() => props.task.estimateMinutes, (minutes) => {
  estimate.value = minutes ? duration(minutes) : ''
}, { immediate: true })

function saveEstimate() {
  const minutes = estimate.value.trim() ? parseDuration(estimate.value) : null
  if (estimate.value.trim() && !minutes) {
    toast.add({ title: t('time.invalidDuration'), color: 'error' })
    estimate.value = props.task.estimateMinutes ? duration(props.task.estimateMinutes) : ''
    return
  }
  if (minutes !== props.task.estimateMinutes) emit('update:estimate', minutes)
}

const form = reactive({ duration: '', date: localDay(), note: '' })
const minutes = computed(() => parseDuration(form.duration))

async function onLog() {
  await run(async () => {
    await log(props.task.id, { date: form.date, minutes: minutes.value!, note: form.note })
    form.duration = ''
    form.note = ''
  })
}

const editing = reactive({ id: undefined as string | undefined, duration: '', note: '' })

function edit(entry: TimeEntryItem | undefined) {
  Object.assign(editing, entry ? { id: entry.id, duration: duration(entry.minutes), note: entry.note } : { id: undefined })
}

async function saveEntry() {
  const id = editing.id!
  if (await run(() => update(id, { minutes: parseDuration(editing.duration)!, note: editing.note }))) edit(undefined)
}
</script>

<template>
  <UFormField :label="t('time.title')">
    <div class="space-y-3">
      <div class="flex items-center gap-2">
        <span class="text-sm text-muted">{{ t('time.estimate') }}</span>
        <UInput
          v-model="estimate"
          :placeholder="t('time.estimatePlaceholder')"
          :aria-label="t('time.estimate')"
          size="sm"
          class="flex-1"
          :disabled="!canEdit"
          @change="saveEstimate"
        />
      </div>

      <div class="space-y-1 text-sm">
        <p>
          {{ t('time.spent', { duration: duration(spent) }) }}
          <template v-if="task.estimateMinutes">
            · {{ spent > task.estimateMinutes ? t('time.over', { duration: duration(spent - task.estimateMinutes) }) : t('time.remaining', { duration: duration(task.estimateMinutes - spent) }) }}
          </template>
        </p>
        <UProgress
          v-if="task.estimateMinutes"
          :model-value="Math.min(spent, task.estimateMinutes)"
          :max="task.estimateMinutes"
          :color="spent > task.estimateMinutes ? 'warning' : 'primary'"
          size="sm"
        />
      </div>

      <template v-if="canEdit">
        <div v-if="running" class="flex items-center gap-1">
          <UButton
            :label="t('time.stop', { duration: duration(elapsed) })"
            icon="i-lucide-square"
            size="sm"
            color="error"
            variant="soft"
            @click="run(stop)"
          />
          <UButton
            :label="t('time.cancel')"
            size="sm"
            color="neutral"
            variant="ghost"
            @click="run(cancel)"
          />
        </div>
        <UButton
          v-else
          :label="t('time.start')"
          icon="i-lucide-play"
          size="sm"
          color="neutral"
          variant="outline"
          @click="run(() => start(task.id))"
        />

        <form class="space-y-2" @submit.prevent="onLog">
          <div class="flex gap-2">
            <UInput
              v-model="form.duration"
              :placeholder="t('time.durationPlaceholder')"
              :aria-label="t('time.duration')"
              size="sm"
              class="w-24"
            />
            <UInput
              v-model="form.date"
              type="date"
              :aria-label="t('time.date')"
              size="sm"
              class="flex-1"
            />
          </div>
          <UInput
            v-model="form.note"
            :placeholder="t('time.note')"
            size="sm"
            class="w-full"
          />
          <UButton
            type="submit"
            :label="t('time.log')"
            size="sm"
            color="neutral"
            variant="outline"
            :disabled="!minutes || !form.date"
          />
        </form>
      </template>

      <ul v-if="entries.length" role="list" class="space-y-1 text-sm">
        <li v-for="entry in entries" :key="entry.id" class="flex items-center gap-2">
          <span class="text-muted shrink-0">{{ shortDate(entry.date, locale) }}</span>
          <span class="truncate" :title="entry.note">{{ entry.userName }}<template v-if="entry.note"> · {{ entry.note }}</template></span>
          <UPopover
            v-if="canEdit && entry.userId === user?.id"
            :open="editing.id === entry.id"
            @update:open="(open: boolean) => edit(open ? entry : undefined)"
          >
            <UButton
              :label="duration(entry.minutes)"
              size="xs"
              color="neutral"
              variant="ghost"
              class="ms-auto shrink-0"
            />
            <template #content>
              <form class="space-y-2 p-2" @submit.prevent="saveEntry">
                <UInput v-model="editing.duration" :aria-label="t('time.duration')" size="sm" />
                <UInput v-model="editing.note" :placeholder="t('time.note')" size="sm" />
                <UButton
                  type="submit"
                  :label="t('common.save')"
                  size="sm"
                  :disabled="!parseDuration(editing.duration)"
                />
              </form>
            </template>
          </UPopover>
          <span v-else class="ms-auto shrink-0 font-medium">{{ duration(entry.minutes) }}</span>
          <UButton
            v-if="canEdit && (entry.userId === user?.id || canManage)"
            icon="i-lucide-x"
            size="xs"
            color="neutral"
            variant="ghost"
            :aria-label="t('time.delete')"
            @click="run(() => remove(entry.id))"
          />
        </li>
      </ul>
    </div>
  </UFormField>
</template>
