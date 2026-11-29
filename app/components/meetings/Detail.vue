<script setup lang="ts">
const props = defineProps<{ meetingId: string | undefined, editable: boolean }>()
const emit = defineEmits<{ close: [], remove: [id: string] }>()

const { t, d } = useI18n()
const toast = useToast()
const { run } = useToastAction()
const { members } = useMembers()
const { meeting, update, createTasks, exportUrl, send } = useMeeting(() => props.meetingId)

const editing = ref(false)
const form = ref(meetingForm())
const notes = ref('')
const chosen = ref<string[]>([])
// A new action starts checked; one the user unchecked stays unchecked when the meeting reloads.
const seenActions = new Set<string>()

// The notes being typed are kept when the meeting reloads; they follow the server only while unchanged.
const savedNotes = ref<string>()
watch(meeting, (value) => {
  if (!value) return
  if (savedNotes.value === undefined || notes.value === savedNotes.value) notes.value = value.notes
  savedNotes.value = value.notes
  const open = value.actions.filter(action => !action.converted).map(action => action.text)
  chosen.value = open.filter(text => chosen.value.includes(text) || !seenActions.has(text))
  open.forEach(text => seenActions.add(text))
}, { immediate: true })
watch(() => props.meetingId, () => {
  savedNotes.value = undefined
  seenActions.clear()
  chosen.value = []
})

const participants = computed(() => [
  ...members.value.filter(member => meeting.value?.participantIds.includes(member.userId)).map(member => member.name),
  ...meeting.value?.guests ?? []
])
const pending = computed(() => meeting.value?.actions.filter(action => !action.converted) ?? [])

function memberName(id: string | null) {
  return members.value.find(member => member.userId === id)?.name
}

function edit() {
  form.value = meetingForm(meeting.value!)
  editing.value = true
}

async function saveFields() {
  if (await run(() => update(meetingBody(form.value)))) {
    editing.value = false
  }
}

function saveNotes() {
  return run(() => update({ notes: notes.value }), t('meetings.notes.saved'))
}

function createChosen() {
  return run(() => createTasks(chosen.value), t('meetings.actions.created', chosen.value.length))
}

async function sendMinutes() {
  await run(async () => {
    const { sent } = await send()
    toast.add({ title: t('meetings.sent', sent), color: sent ? 'success' : 'warning' })
  })
}
</script>

<template>
  <USlideover
    :open="!!meetingId"
    :title="meeting?.title ?? ''"
    :ui="{ content: 'max-w-3xl' }"
    @update:open="value => !value && emit('close')"
  >
    <template #body>
      <div v-if="meeting" class="space-y-6">
        <form v-if="editing" class="space-y-4" @submit.prevent="saveFields">
          <MeetingsFields v-model="form" />
          <div class="flex gap-2">
            <UButton type="submit" :label="t('common.save')" :disabled="!form.title.trim() || !form.startsAt" />
            <UButton
              :label="t('common.cancel')"
              color="neutral"
              variant="ghost"
              @click="editing = false"
            />
          </div>
        </form>
        <div v-else class="space-y-3 text-sm">
          <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted">
            <span class="flex items-center gap-1.5">
              <UIcon name="i-lucide-calendar-clock" />
              {{ d(new Date(meeting.startsAt), { dateStyle: 'full', timeStyle: 'short' }) }} · {{ t('meetings.minutes', { count: meeting.durationMinutes }) }}
            </span>
            <span v-if="meeting.location" class="flex items-center gap-1.5 min-w-0">
              <UIcon name="i-lucide-map-pin" />
              <ULink
                v-if="/^https?:\/\//.test(meeting.location)"
                :to="meeting.location"
                target="_blank"
                class="truncate"
              >{{ meeting.location }}</ULink>
              <span v-else class="truncate">{{ meeting.location }}</span>
            </span>
          </div>
          <p v-if="participants.length" class="flex items-center gap-1.5 text-muted">
            <UIcon name="i-lucide-users" />
            {{ participants.join(', ') }}
          </p>
          <div v-if="meeting.agenda.length">
            <h3 class="font-medium text-highlighted mb-1">
              {{ t('meetings.fields.agenda') }}
            </h3>
            <ol class="list-decimal ps-5 space-y-0.5">
              <li v-for="(item, index) in meeting.agenda" :key="index">
                {{ item }}
              </li>
            </ol>
          </div>
          <UButton
            v-if="editable"
            :label="t('meetings.edit')"
            icon="i-lucide-pencil"
            color="neutral"
            variant="outline"
            size="sm"
            @click="edit"
          />
        </div>

        <section class="space-y-2">
          <h3 class="text-sm font-medium text-highlighted">
            {{ t('meetings.notes.title') }}
          </h3>
          <template v-if="editable">
            <TasksEditor v-model="notes" :placeholder="t('meetings.notes.placeholder')" />
            <div class="flex items-center justify-between gap-2">
              <p class="text-xs text-muted">
                {{ t('meetings.notes.help') }}
              </p>
              <UButton :label="t('meetings.notes.save')" :disabled="notes === meeting.notes" @click="saveNotes" />
            </div>
          </template>
          <TasksMarkdown v-else-if="meeting.notes" :value="meeting.notes" />
          <p v-else class="text-sm text-muted">
            {{ t('meetings.notes.empty') }}
          </p>
        </section>

        <section v-if="meeting.actions.length" class="space-y-2">
          <h3 class="text-sm font-medium text-highlighted">
            {{ t('meetings.actions.title') }}
          </h3>
          <ul class="divide-y divide-default">
            <li v-for="action in meeting.actions" :key="action.text" class="flex items-center gap-3 py-2 text-sm">
              <UCheckbox
                v-if="!action.converted && editable"
                :model-value="chosen.includes(action.text)"
                @update:model-value="value => chosen = value ? [...chosen, action.text] : chosen.filter(text => text !== action.text)"
              />
              <UIcon v-else-if="action.converted" name="i-lucide-square-check" class="size-4 text-success" />
              <span class="flex-1 min-w-0 truncate text-highlighted">{{ action.title }}</span>
              <TasksAssignee v-if="memberName(action.assigneeId)" :name="memberName(action.assigneeId)!" />
              <UBadge
                v-else-if="action.mention"
                :label="`@${action.mention}`"
                color="warning"
                variant="subtle"
                size="sm"
              />
              <TasksDueDate v-if="action.due" :date="action.due" :done="action.task?.status === 'done'" />
              <ULink v-if="action.task" :to="taskPath(action.task.ref)" class="text-muted shrink-0">
                {{ action.task.ref }}
              </ULink>
            </li>
          </ul>
          <UButton
            v-if="editable && pending.length"
            :label="t('meetings.actions.create', chosen.length)"
            icon="i-lucide-list-plus"
            :disabled="!chosen.length || notes !== meeting.notes"
            @click="createChosen"
          />
        </section>
      </div>
    </template>
    <template v-if="meeting" #footer>
      <div class="flex w-full flex-wrap justify-between gap-2">
        <div class="flex gap-2">
          <UButton
            :label="t('meetings.export')"
            icon="i-lucide-download"
            color="neutral"
            variant="outline"
            :to="exportUrl"
            external
            download
          />
          <UButton
            v-if="editable && meeting.participantIds.length"
            :label="t('meetings.send')"
            icon="i-lucide-send"
            color="neutral"
            variant="outline"
            @click="sendMinutes"
          />
        </div>
        <UButton
          v-if="editable"
          :label="t('common.delete')"
          icon="i-lucide-trash"
          color="error"
          variant="ghost"
          @click="emit('remove', meeting.id)"
        />
      </div>
    </template>
  </USlideover>
</template>
