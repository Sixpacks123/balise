<script setup lang="ts">
import { projectKinds, type ProjectKind } from '#shared/schemas/projects'

defineProps<{ label?: string, help?: string }>()
const kind = defineModel<ProjectKind>({ required: true })

const { t } = useI18n()
const icons: Record<ProjectKind, string> = { development: 'i-lucide-code', general: 'i-lucide-briefcase' }
const items = computed(() => projectKinds.map(value => ({
  value,
  label: t(`projects.kinds.${value}`),
  description: t(`projects.kinds.${value}Description`),
  icon: icons[value]
})))
</script>

<template>
  <UFormField :label="label ?? t('projects.kinds.label')" name="kind" :help="help">
    <URadioGroup
      v-model="kind"
      :items="items"
      variant="card"
      class="w-full"
    >
      <template #label="{ item }">
        <span class="flex items-center gap-1.5">
          <UIcon :name="item.icon" class="size-4" />
          {{ item.label }}
        </span>
      </template>
    </URadioGroup>
  </UFormField>
</template>
