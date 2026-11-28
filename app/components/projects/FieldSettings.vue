<script setup lang="ts">
import { motion } from 'motion-v'
import { customFieldTypes, type CustomFieldType, type FieldOption } from '#shared/schemas/fields'
import { labelColors } from '#shared/schemas/tasks'

const props = defineProps<{ project: ProjectItem }>()

const { t } = useI18n()
const toast = useToast()
const { fields, create, update, remove } = useCustomFields(() => props.project.id)

const typeIcons: Record<CustomFieldType, string> = {
  text: 'i-lucide-type',
  number: 'i-lucide-hash',
  date: 'i-lucide-calendar',
  select: 'i-lucide-circle-chevron-down',
  multi_select: 'i-lucide-list-checks',
  checkbox: 'i-lucide-square-check',
  url: 'i-lucide-link',
  member: 'i-lucide-user'
}
const typeItems = computed(() => customFieldTypes.map(type => ({ label: t(`fields.types.${type}`), icon: typeIcons[type], value: type })))
const colorItems = labelColors.map(color => ({ label: color, value: color, chip: { color } }))
const hasOptions = (type: CustomFieldType) => type === 'select' || type === 'multi_select'

async function run(action: () => Promise<unknown>) {
  try {
    await action()
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}

function rename(field: CustomFieldItem, value: string) {
  const name = value.trim()
  if (name && name !== field.name) {
    run(() => update(field.id, { name }))
  }
}

function move(index: number, step: -1 | 1) {
  const list = fields.value
  const neighbour = list[index + step]
  if (!neighbour) return
  const beyond = list[index + 2 * step]?.position
  const position = beyond === undefined ? neighbour.position + step : (neighbour.position + beyond) / 2
  run(() => update(list[index]!.id, { position }))
}

function newOptionId() {
  return crypto.randomUUID().slice(0, 8)
}

function setOptions(field: CustomFieldItem, options: FieldOption[]) {
  return run(() => update(field.id, { options }))
}

function addOption(field: CustomFieldItem, event: Event) {
  const input = event.target as HTMLInputElement
  const label = input.value.trim()
  if (!label) return
  input.value = ''
  setOptions(field, [...field.options, { id: newOptionId(), label, color: 'neutral' }])
}

const newName = ref('')
const newType = ref<CustomFieldType>('text')

async function add() {
  const name = newName.value.trim()
  if (!name) return
  await run(() => create({ name, type: newType.value }))
  newName.value = ''
}

const removing = ref<CustomFieldItem>()

async function confirmRemove() {
  const field = removing.value
  if (!field) return
  await run(() => remove(field.id))
  removing.value = undefined
}
</script>

<template>
  <UPageCard
    :title="t('fields.settings.title')"
    :description="t('fields.settings.description')"
    variant="subtle"
  >
    <p v-if="!fields.length" class="text-sm text-muted">
      {{ t('fields.settings.empty') }}
    </p>
    <ul v-else role="list" class="space-y-3">
      <motion.li
        v-for="(field, index) in fields"
        :key="field.id"
        layout
        :transition="{ type: 'spring', stiffness: 520, damping: 38 }"
        class="space-y-2"
      >
        <div class="flex flex-wrap items-center gap-2">
          <UBadge
            :label="t(`fields.types.${field.type}`)"
            :icon="typeIcons[field.type]"
            color="neutral"
            variant="subtle"
            class="w-36"
          />
          <UInput
            :model-value="field.name"
            :maxlength="40"
            :aria-label="t('fields.settings.name')"
            class="flex-1 min-w-40"
            @change="(event: Event) => rename(field, (event.target as HTMLInputElement).value)"
          />
          <UFieldGroup>
            <UButton
              icon="i-lucide-arrow-up"
              color="neutral"
              variant="outline"
              :disabled="index === 0"
              :aria-label="t('fields.settings.up')"
              @click="move(index, -1)"
            />
            <UButton
              icon="i-lucide-arrow-down"
              color="neutral"
              variant="outline"
              :disabled="index === fields.length - 1"
              :aria-label="t('fields.settings.down')"
              @click="move(index, 1)"
            />
          </UFieldGroup>
          <UButton
            icon="i-lucide-trash-2"
            color="neutral"
            variant="ghost"
            :aria-label="t('fields.settings.remove')"
            @click="removing = field"
          />
        </div>
        <div v-if="hasOptions(field.type)" class="flex flex-wrap items-center gap-2 ps-4 sm:ps-38">
          <UFieldGroup v-for="option in field.options" :key="option.id" size="sm">
            <USelect
              :model-value="option.color"
              :items="colorItems"
              :aria-label="t('fields.settings.optionColor', { option: option.label })"
              class="w-28"
              @update:model-value="color => setOptions(field, field.options.map(item => item.id === option.id ? { ...item, color } : item))"
            />
            <UBadge :label="option.label" color="neutral" variant="outline" />
            <UButton
              icon="i-lucide-x"
              color="neutral"
              variant="outline"
              :aria-label="t('fields.settings.removeOption', { option: option.label })"
              @click="setOptions(field, field.options.filter(item => item.id !== option.id))"
            />
          </UFieldGroup>
          <UInput
            :placeholder="t('fields.settings.newOption')"
            :maxlength="60"
            size="sm"
            class="w-40"
            @keydown.enter.prevent="(event: Event) => addOption(field, event)"
          />
        </div>
      </motion.li>
    </ul>
    <form class="flex flex-wrap gap-2" @submit.prevent="add">
      <UInput
        v-model="newName"
        :placeholder="t('fields.settings.newName')"
        :maxlength="40"
        class="flex-1 min-w-40"
      />
      <USelect
        v-model="newType"
        :items="typeItems"
        :aria-label="t('fields.settings.type')"
        class="w-44"
      />
      <UButton
        type="submit"
        :label="t('fields.settings.add')"
        icon="i-lucide-plus"
        color="neutral"
        variant="outline"
        :disabled="!newName.trim()"
      />
    </form>

    <UModal
      :open="!!removing"
      :title="t('fields.settings.removeTitle', { name: removing?.name ?? '' })"
      :description="t('fields.settings.removeDescription')"
      @update:open="open => !open && (removing = undefined)"
    >
      <template #footer>
        <UButton
          :label="t('common.cancel')"
          color="neutral"
          variant="ghost"
          @click="removing = undefined"
        />
        <UButton :label="t('fields.settings.remove')" color="error" @click="confirmRemove" />
      </template>
    </UModal>
  </UPageCard>
</template>
