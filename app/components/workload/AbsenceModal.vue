<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { createAbsenceSchema, type CreateAbsenceInput } from '#shared/schemas/workload'

const props = defineProps<{ members: WorkloadRow[] }>()
const open = defineModel<boolean>('open', { default: false })

const { t } = useI18n()
const { user } = useUserSession()
const { canManage } = usePermissions()
const { addAbsence } = useWorkload()
const { run, busy } = useToastAction()

const state = reactive<CreateAbsenceInput>({ userId: undefined, startDate: '', endDate: '', note: '' })
const memberItems = computed(() => props.members.map(member => ({ label: member.name, value: member.userId })))

watch(open, (value) => {
  if (value) {
    Object.assign(state, { userId: user.value?.id, startDate: '', endDate: '', note: '' })
  }
})

async function onSubmit(event: FormSubmitEvent<CreateAbsenceInput>) {
  if (await run(() => addAbsence(event.data), t('workload.absence.created'))) {
    open.value = false
  }
}
</script>

<template>
  <UModal v-model:open="open" :title="t('workload.absence.add')" :description="t('workload.absence.addDescription')">
    <template #body>
      <UForm
        :schema="createAbsenceSchema"
        :state="state"
        class="space-y-4"
        @submit="onSubmit"
      >
        <UFormField v-if="canManage" :label="t('workload.absence.member')" name="userId">
          <USelect v-model="state.userId" :items="memberItems" class="w-full" />
        </UFormField>
        <div class="grid grid-cols-2 gap-4">
          <UFormField :label="t('workload.absence.from')" name="startDate">
            <UInput v-model="state.startDate" type="date" class="w-full" />
          </UFormField>
          <UFormField :label="t('workload.absence.to')" name="endDate">
            <UInput v-model="state.endDate" type="date" class="w-full" />
          </UFormField>
        </div>
        <UFormField :label="t('workload.absence.note')" name="note" :description="t('workload.absence.noteHelp')">
          <UInput v-model="state.note" class="w-full" />
        </UFormField>
        <UButton type="submit" :label="t('common.add')" :loading="busy" />
      </UForm>
    </template>
  </UModal>
</template>
