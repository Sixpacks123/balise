<script setup lang="ts">
import { createCycleSchema, createMilestoneSchema, createReleaseSchema } from '#shared/schemas/planning'

const props = defineProps<{ kind: 'milestone' | 'cycle' | 'release', projectId: string, noRelease?: boolean }>()
const emit = defineEmits<{ created: [] }>()
const open = defineModel<boolean>('open', { default: false })

const { create } = usePlanning(() => props.projectId)
const toast = useToast()
const { t } = useI18n()

const type = ref<'milestone' | 'release'>(props.kind === 'release' ? 'release' : 'milestone')
const kind = computed(() => props.kind === 'cycle' ? 'cycle' : type.value)
const config = computed(() => ({
  milestone: { title: 'planning.newMilestone', schema: createMilestoneSchema },
  cycle: { title: 'planning.newCycle', schema: createCycleSchema },
  release: { title: 'planning.newMilestone', schema: createReleaseSchema }
}[kind.value]))
const kindItems = computed(() => (['milestone', 'release'] as const).map(value => ({
  value,
  label: t(`roadmap.kind.${value}`),
  description: t(`roadmap.kindDescription.${value}`)
})))

const state = reactive({ name: '', description: '', targetDate: '', startDate: '', endDate: '', shared: false })

function body() {
  const base = { projectId: props.projectId, name: state.name }
  return kind.value === 'cycle'
    ? { ...base, projectId: state.shared ? null : props.projectId, startDate: state.startDate, endDate: state.endDate }
    : { ...base, description: state.description, targetDate: state.targetDate || null }
}

async function onSubmit() {
  const parsed = config.value.schema.safeParse(body())
  if (!parsed.success) {
    toast.add({ title: parsed.error.issues[0]?.message ?? t('errors.invalidInput'), color: 'error' })
    return
  }
  try {
    await create(kind.value, parsed.data)
    Object.assign(state, { name: '', description: '', targetDate: '', startDate: '', endDate: '', shared: false })
    open.value = false
    emit('created')
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}
</script>

<template>
  <UModal v-model:open="open" :title="t(config.title)">
    <template #body>
      <form class="space-y-4" @submit.prevent="onSubmit">
        <UFormField v-if="props.kind !== 'cycle' && !noRelease" :label="t('roadmap.type')">
          <URadioGroup
            v-model="type"
            :items="kindItems"
            variant="card"
            orientation="horizontal"
            :ui="{ fieldset: 'grid grid-cols-2 gap-2' }"
          />
        </UFormField>
        <UFormField :label="t('common.name')" required>
          <UInput
            v-model="state.name"
            class="w-full"
            :placeholder="kind === 'release' ? 'v1.2.0' : undefined"
            autofocus
          />
        </UFormField>
        <template v-if="kind === 'cycle'">
          <div class="grid grid-cols-2 gap-4">
            <UFormField :label="t('planning.start')" required>
              <UInput v-model="state.startDate" type="date" class="w-full" />
            </UFormField>
            <UFormField :label="t('planning.end')" required>
              <UInput v-model="state.endDate" type="date" class="w-full" />
            </UFormField>
          </div>
          <UCheckbox v-model="state.shared" :label="t('planning.shared')" :description="t('planning.sharedDescription')" />
        </template>
        <template v-else>
          <UFormField :label="t('planning.targetDate')">
            <UInput v-model="state.targetDate" type="date" class="w-full" />
          </UFormField>
          <UFormField :label="t('tasks.fields.description')">
            <UTextarea v-model="state.description" class="w-full" />
          </UFormField>
        </template>
        <UButton type="submit" :label="t('common.create')" :disabled="!state.name.trim()" />
      </form>
    </template>
  </UModal>
</template>
