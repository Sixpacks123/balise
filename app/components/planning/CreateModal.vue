<script setup lang="ts">
import { createCycleSchema, createMilestoneSchema, createReleaseSchema } from '#shared/schemas/planning'

const props = defineProps<{ kind: 'milestone' | 'cycle' | 'release', projectId: string }>()
const emit = defineEmits<{ created: [] }>()
const open = defineModel<boolean>('open', { default: false })

const { current } = useWorkspaces()
const toast = useToast()

const config = {
  milestone: { title: 'New milestone', url: 'milestones', schema: createMilestoneSchema },
  cycle: { title: 'New cycle', url: 'cycles', schema: createCycleSchema },
  release: { title: 'New release', url: 'releases', schema: createReleaseSchema }
}[props.kind]

const state = reactive({ name: '', description: '', targetDate: '', startDate: '', endDate: '' })

function body() {
  const base = { projectId: props.projectId, name: state.name }
  return props.kind === 'cycle'
    ? { ...base, startDate: state.startDate, endDate: state.endDate }
    : { ...base, description: state.description, targetDate: state.targetDate || null }
}

async function onSubmit() {
  const parsed = config.schema.safeParse(body())
  if (!parsed.success) {
    toast.add({ title: parsed.error.issues[0]?.message ?? 'Invalid input', color: 'error' })
    return
  }
  try {
    const url: string = `/api/workspaces/${current.value?.id}/${config.url}`
    await $fetch(url, { method: 'POST', body: parsed.data })
    Object.assign(state, { name: '', description: '', targetDate: '', startDate: '', endDate: '' })
    open.value = false
    emit('created')
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}
</script>

<template>
  <UModal v-model:open="open" :title="config.title">
    <template #body>
      <form class="space-y-4" @submit.prevent="onSubmit">
        <UFormField label="Name" required>
          <UInput
            v-model="state.name"
            class="w-full"
            :placeholder="kind === 'release' ? 'v1.2.0' : undefined"
            autofocus
          />
        </UFormField>
        <template v-if="kind === 'cycle'">
          <div class="grid grid-cols-2 gap-4">
            <UFormField label="Start" required>
              <UInput v-model="state.startDate" type="date" class="w-full" />
            </UFormField>
            <UFormField label="End" required>
              <UInput v-model="state.endDate" type="date" class="w-full" />
            </UFormField>
          </div>
        </template>
        <template v-else>
          <UFormField label="Target date">
            <UInput v-model="state.targetDate" type="date" class="w-full" />
          </UFormField>
          <UFormField label="Description">
            <UTextarea v-model="state.description" class="w-full" />
          </UFormField>
        </template>
        <UButton type="submit" label="Create" :disabled="!state.name.trim()" />
      </form>
    </template>
  </UModal>
</template>
