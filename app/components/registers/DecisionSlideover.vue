<script setup lang="ts">
import { decisionStatuses, type UpdateDecisionInput } from '#shared/schemas/registers'

const props = defineProps<{
  decision: DecisionItem | null
  decisions: DecisionItem[]
  tasks: TaskItem[]
  editable: boolean
}>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ save: [input: Required<UpdateDecisionInput>], remove: [] }>()

const { t } = useI18n()
const { members } = useMembers()

const blank = (): Required<UpdateDecisionInput> => ({
  title: '', context: '', decision: '', decidedOn: null, deciderId: null, status: 'proposed', supersededById: null, taskIds: []
})
const state = reactive(blank())
watch([open, () => props.decision], () => {
  const decision = props.decision
  Object.assign(state, decision
    ? { title: decision.title, context: decision.context, decision: decision.decision, decidedOn: decision.decidedOn, deciderId: decision.deciderId, status: decision.status, supersededById: decision.supersededById, taskIds: decision.tasks.map(task => task.id) }
    : blank())
}, { immediate: true })

const statusItems = computed(() => decisionStatuses.map(value => ({ label: t(`registers.decisions.status.${value}`), value })))
const memberItems = computed(() => members.value.filter(member => member.role !== 'guest').map(member => ({ label: member.name, value: member.userId })))
const replacementItems = computed(() => props.decisions.filter(item => item.id !== props.decision?.id).map(item => ({ label: item.title, value: item.id })))
const taskItems = computed(() => props.tasks.map(task => ({ label: `${task.ref} ${task.title}`, value: task.id })))
const decidedOn = computed({ get: () => state.decidedOn ?? '', set: value => state.decidedOn = value || null })

function submit() {
  emit('save', { ...state, supersededById: state.status === 'superseded' ? state.supersededById : null })
}
</script>

<template>
  <USlideover v-model:open="open" :title="decision ? decision.title : t('registers.decisions.new')">
    <template #body>
      <form id="decision-form" class="space-y-4" @submit.prevent="submit">
        <UFormField :label="t('registers.fields.title')" required>
          <UInput
            v-model="state.title"
            class="w-full"
            :disabled="!editable"
            autofocus
          />
        </UFormField>
        <div class="grid grid-cols-2 gap-3">
          <UFormField :label="t('registers.fields.status')">
            <USelect
              v-model="state.status"
              :items="statusItems"
              class="w-full"
              :disabled="!editable"
            />
          </UFormField>
          <UFormField :label="t('registers.decisions.decidedOn')">
            <UInput
              v-model="decidedOn"
              type="date"
              class="w-full"
              :disabled="!editable"
            />
          </UFormField>
          <UFormField :label="t('registers.decisions.decider')" class="col-span-2">
            <USelectMenu
              v-model="state.deciderId"
              :items="memberItems"
              value-key="value"
              :placeholder="t('registers.none')"
              clear
              class="w-full"
              :disabled="!editable"
            />
          </UFormField>
          <UFormField v-if="state.status === 'superseded'" :label="t('registers.decisions.supersededBy')" class="col-span-2">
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
        </div>
        <UFormField :label="t('registers.decisions.context')">
          <UTextarea
            v-model="state.context"
            :rows="3"
            class="w-full"
            :disabled="!editable"
          />
        </UFormField>
        <UFormField :label="t('registers.decisions.decision')">
          <UTextarea
            v-model="state.decision"
            :rows="3"
            class="w-full"
            :disabled="!editable"
          />
        </UFormField>
        <UFormField :label="t('registers.decisions.tasks')">
          <USelectMenu
            v-model="state.taskIds"
            :items="taskItems"
            value-key="value"
            multiple
            :placeholder="t('registers.none')"
            class="w-full"
            :disabled="!editable"
          />
        </UFormField>
        <ul v-if="decision?.tasks.length" class="divide-y divide-default">
          <li v-for="task in decision.tasks" :key="task.id" class="py-2 text-sm truncate">
            <ULink :to="taskPath(task.ref)">
              <span class="text-muted">{{ task.ref }}</span> {{ task.title }}
            </ULink>
          </li>
        </ul>
      </form>
    </template>
    <template v-if="editable" #footer>
      <div class="flex w-full justify-between gap-2">
        <UButton
          type="submit"
          form="decision-form"
          :label="decision ? t('common.save') : t('common.create')"
          :disabled="!state.title.trim()"
        />
        <UButton
          v-if="decision"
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
