<script setup lang="ts">
import type { FieldValue } from '#shared/schemas/tasks'

const props = defineProps<{
  field: CustomFieldItem
  members: MemberItem[]
  /** Borderless, for a table cell. */
  compact?: boolean
  disabled?: boolean
}>()
const value = defineModel<FieldValue | null | undefined>()

const { t } = useI18n()

const variant = computed(() => props.compact ? 'ghost' : 'outline')
const size = computed(() => props.compact ? 'sm' : 'md')

const optionItems = computed(() => props.field.options.map(option => ({ label: option.label, chip: { color: option.color }, value: option.id })))
const selectItems = computed(() => [{ label: t('fields.empty'), value: null }, ...optionItems.value])
const memberItems = computed(() => [
  { label: t('fields.empty'), value: null },
  ...props.members.map(member => ({ label: member.name, avatar: { alt: member.name, color: avatarColor(member.name) }, value: member.userId }))
])

const inputType = computed(() => ({ number: 'number', date: 'date', url: 'url' } as Record<string, string>)[props.field.type] ?? 'text')

/** Text inputs save on change (blur or Enter), not on every key. */
function commit(event: Event) {
  const raw = (event.target as HTMLInputElement).value.trim()
  const next = !raw ? null : props.field.type === 'number' ? Number(raw) : raw
  if (next !== (value.value ?? null)) {
    value.value = next
  }
}
</script>

<template>
  <UCheckbox
    v-if="field.type === 'checkbox'"
    :model-value="value === true"
    :disabled="disabled"
    :aria-label="field.name"
    @update:model-value="(checked: boolean | 'indeterminate') => value = checked === true ? true : null"
  />
  <USelect
    v-else-if="field.type === 'select'"
    :model-value="(value as string | null | undefined) ?? undefined"
    :items="selectItems"
    :placeholder="compact ? undefined : t('fields.empty')"
    :variant="variant"
    :size="size"
    :disabled="disabled"
    :aria-label="field.name"
    class="w-full"
    @update:model-value="(next: string | null) => value = next"
  />
  <USelectMenu
    v-else-if="field.type === 'multi_select'"
    :model-value="(value as string[] | undefined) ?? []"
    :items="optionItems"
    value-key="value"
    multiple
    :variant="variant"
    :size="size"
    :disabled="disabled"
    :placeholder="compact ? undefined : t('fields.empty')"
    :aria-label="field.name"
    class="w-full"
    @update:model-value="(next: string[]) => value = next.length ? next : null"
  />
  <USelect
    v-else-if="field.type === 'member'"
    :model-value="(value as string | null | undefined) ?? undefined"
    :items="memberItems"
    :placeholder="compact ? undefined : t('fields.empty')"
    :variant="variant"
    :size="size"
    :disabled="disabled"
    :aria-label="field.name"
    class="w-full"
    @update:model-value="(next: string | null) => value = next"
  />
  <UInput
    v-else
    :model-value="value === undefined || value === null ? '' : String(value)"
    :type="inputType"
    :variant="variant"
    :size="size"
    :disabled="disabled"
    :aria-label="field.name"
    class="w-full"
    @change="commit"
  >
    <template v-if="field.type === 'url' && value" #trailing>
      <UButton
        :to="String(value)"
        target="_blank"
        rel="noopener noreferrer"
        icon="i-lucide-external-link"
        color="neutral"
        variant="link"
        size="xs"
        :aria-label="t('fields.open')"
      />
    </template>
  </UInput>
</template>
