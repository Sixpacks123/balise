<script setup lang="ts">
import { noteKinds, noteMaxLength, type UpdateNoteInput } from '#shared/schemas/memory'

const props = defineProps<{
  note: NoteItem | null
  notes: NoteItem[]
  tasks: TaskItem[]
  editable: boolean
}>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ save: [input: Required<UpdateNoteInput>], remove: [] }>()

const { t } = useI18n()

const blank = (): Required<UpdateNoteInput> => ({ kind: 'fact', body: '', taskId: null, supersededById: null })
const state = reactive(blank())
watch([open, () => props.note], () => {
  const note = props.note
  Object.assign(state, note ? { kind: note.kind, body: note.body, taskId: note.taskId, supersededById: note.supersededById } : blank())
}, { immediate: true })

const kindItems = computed(() => noteKinds.map(value => ({ label: t(`memory.kinds.${value}`), value })))
const taskItems = computed(() => props.tasks.map(task => ({ label: `${task.ref} ${task.title}`, value: task.id })))
const replacementItems = computed(() => props.notes
  .filter(item => item.id !== props.note?.id && (!item.supersededById || item.id === props.note?.supersededById))
  .map(item => ({ label: item.body, value: item.id })))
</script>

<template>
  <USlideover v-model:open="open" :title="note ? t('memory.edit') : t('memory.new')">
    <template #body>
      <form id="note-form" class="space-y-4" @submit.prevent="emit('save', { ...state })">
        <UFormField :label="t('memory.kind')">
          <USelect
            v-model="state.kind"
            :items="kindItems"
            class="w-full"
            :disabled="!editable"
          />
        </UFormField>
        <UFormField :label="t('memory.note')" :help="t('memory.noteHelp')" required>
          <UTextarea
            v-model="state.body"
            :rows="4"
            :maxlength="noteMaxLength"
            class="w-full"
            :disabled="!editable"
            autofocus
          />
        </UFormField>
        <UFormField :label="t('memory.task')">
          <USelectMenu
            v-model="state.taskId"
            :items="taskItems"
            value-key="value"
            :placeholder="t('registers.none')"
            clear
            class="w-full"
            :disabled="!editable"
          />
        </UFormField>
        <UFormField v-if="note" :label="t('memory.supersededBy')" :help="t('memory.supersededByHelp')">
          <USelectMenu
            v-model="state.supersededById"
            :items="replacementItems"
            value-key="value"
            :placeholder="t('registers.none')"
            clear
            class="w-full"
            :disabled="!editable"
          />
        </UFormField>
      </form>
    </template>
    <template v-if="editable" #footer>
      <div class="flex w-full justify-between gap-2">
        <UButton
          type="submit"
          form="note-form"
          :label="note ? t('common.save') : t('common.create')"
          :disabled="!state.body.trim()"
        />
        <UButton
          v-if="note"
          :label="t('common.delete')"
          icon="i-lucide-trash"
          color="error"
          variant="ghost"
          @click="emit('remove')"
        />
      </div>
    </template>
  </USlideover>
</template>
