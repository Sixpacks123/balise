<script setup lang="ts">
import { riskCriticality, riskLevels, riskStatuses, type UpdateRiskInput } from '#shared/schemas/registers'

const props = defineProps<{
  risk: RiskItem | null
  milestones: MilestoneItem[]
  releases?: ReleaseItem[]
  editable: boolean
}>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ save: [input: Required<UpdateRiskInput>], remove: [], createTask: [] }>()

const { t } = useI18n()
const { members } = useMembers()

const blank = (): Required<UpdateRiskInput> => ({
  title: '', description: '', probability: 'medium', impact: 'medium', ownerId: null, mitigation: '', status: 'open', reviewDate: null, milestoneId: null, releaseId: null
})
const state = reactive(blank())
watch([open, () => props.risk], () => {
  const risk = props.risk
  Object.assign(state, risk
    ? { title: risk.title, description: risk.description, probability: risk.probability, impact: risk.impact, ownerId: risk.ownerId, mitigation: risk.mitigation, status: risk.status, reviewDate: risk.reviewDate, milestoneId: risk.milestoneId, releaseId: risk.releaseId }
    : blank())
}, { immediate: true })

const criticality = computed(() => riskCriticality(state))
const levelItems = computed(() => riskLevels.map(value => ({ label: t(`registers.levels.${value}`), value })))
const statusItems = computed(() => riskStatuses.map(value => ({ label: t(`registers.risks.status.${value}`), value })))
const memberItems = computed(() => members.value.filter(member => member.role !== 'guest').map(member => ({ label: member.name, value: member.userId })))
const milestoneItems = computed(() => [{ label: t('registers.none'), value: null }, ...props.milestones.map(item => ({ label: item.name, value: item.id }))])
const releaseItems = computed(() => [{ label: t('registers.none'), value: null }, ...(props.releases ?? []).map(item => ({ label: item.name, value: item.id }))])
const reviewDate = computed({ get: () => state.reviewDate ?? '', set: value => state.reviewDate = value || null })
const canCreateTask = computed(() => props.editable && props.risk && !props.risk.mitigationTaskRef && props.risk.mitigation.trim() && state.mitigation === props.risk.mitigation)
</script>

<template>
  <USlideover v-model:open="open" :title="risk ? risk.title : t('registers.risks.new')">
    <template #body>
      <form id="risk-form" class="space-y-4" @submit.prevent="emit('save', { ...state })">
        <UFormField :label="t('registers.fields.title')" required>
          <UInput
            v-model="state.title"
            class="w-full"
            :disabled="!editable"
            autofocus
          />
        </UFormField>
        <div class="grid grid-cols-3 gap-3 items-end">
          <UFormField :label="t('registers.risks.probability')">
            <USelect
              v-model="state.probability"
              :items="levelItems"
              class="w-full"
              :disabled="!editable"
            />
          </UFormField>
          <UFormField :label="t('registers.risks.impact')">
            <USelect
              v-model="state.impact"
              :items="levelItems"
              class="w-full"
              :disabled="!editable"
            />
          </UFormField>
          <UFormField :label="t('registers.risks.criticality')">
            <RegistersCriticalityBadge :level="criticality" />
          </UFormField>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <UFormField :label="t('registers.fields.status')">
            <USelect
              v-model="state.status"
              :items="statusItems"
              class="w-full"
              :disabled="!editable"
            />
          </UFormField>
          <UFormField :label="t('registers.risks.reviewDate')">
            <UInput
              v-model="reviewDate"
              type="date"
              class="w-full"
              :disabled="!editable"
            />
          </UFormField>
          <UFormField :label="t('registers.risks.owner')" class="col-span-2">
            <USelectMenu
              v-model="state.ownerId"
              :items="memberItems"
              value-key="value"
              :placeholder="t('registers.none')"
              clear
              class="w-full"
              :disabled="!editable"
            />
          </UFormField>
          <UFormField :label="t('tasks.fields.milestone')">
            <USelect
              v-model="state.milestoneId"
              :items="milestoneItems"
              class="w-full"
              :disabled="!editable"
            />
          </UFormField>
          <UFormField v-if="releases" :label="t('tasks.fields.release')">
            <USelect
              v-model="state.releaseId"
              :items="releaseItems"
              class="w-full"
              :disabled="!editable"
            />
          </UFormField>
        </div>
        <UFormField :label="t('registers.fields.description')">
          <UTextarea
            v-model="state.description"
            :rows="3"
            class="w-full"
            :disabled="!editable"
          />
        </UFormField>
        <UFormField :label="t('registers.risks.mitigation')" :help="t('registers.risks.mitigationHelp')">
          <UTextarea
            v-model="state.mitigation"
            :rows="3"
            class="w-full"
            :disabled="!editable"
          />
        </UFormField>
        <div v-if="risk?.mitigationTaskRef" class="flex items-center gap-2 text-sm">
          <UIcon name="i-lucide-square-check" class="text-muted" />
          <span class="text-muted">{{ t('registers.risks.mitigationTask') }}</span>
          <ULink :to="taskPath(risk.mitigationTaskRef)" class="font-medium">
            {{ risk.mitigationTaskRef }}
          </ULink>
        </div>
        <UButton
          v-else-if="canCreateTask"
          :label="t('registers.risks.createTask')"
          icon="i-lucide-list-plus"
          color="neutral"
          variant="outline"
          @click="emit('createTask')"
        />
      </form>
    </template>
    <template v-if="editable" #footer>
      <div class="flex w-full justify-between gap-2">
        <UButton
          type="submit"
          form="risk-form"
          :label="risk ? t('common.save') : t('common.create')"
          :disabled="!state.title.trim()"
        />
        <UButton
          v-if="risk"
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
