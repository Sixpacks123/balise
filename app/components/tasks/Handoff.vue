<script setup lang="ts">
import type { HandoffInput } from '#shared/schemas/tasks'

const props = defineProps<{ task: TaskItem }>()

const { t, d } = useI18n()
const { run } = useToastAction()
const { canEdit } = usePermissions()
const { handoff, save } = useTaskHandoff(() => props.task.id)

const fields = ['done', 'files', 'remaining', 'risks'] as const

const editing = ref(false)
const form = ref<Record<keyof HandoffInput, string>>({ done: '', files: '', remaining: '', risks: '' })

function onEdit() {
  form.value = Object.fromEntries(fields.map(field => [field, handoff.value?.[field].join('\n') ?? ''])) as typeof form.value
  editing.value = true
}

async function onSave() {
  const input = Object.fromEntries(fields.map(field => [field, form.value[field].split('\n').map(line => line.trim()).filter(Boolean)])) as HandoffInput
  if (await run(() => save(input), t('tasks.handoff.saved'))) {
    editing.value = false
  }
}
</script>

<template>
  <section class="space-y-3">
    <div class="flex items-center justify-between gap-2">
      <h2 class="font-display text-lg font-semibold text-highlighted">
        {{ t('tasks.handoff.title') }}
      </h2>
      <UButton
        v-if="canEdit && !editing"
        :label="handoff ? t('common.edit') : t('tasks.handoff.write')"
        icon="i-lucide-pencil"
        size="sm"
        color="neutral"
        variant="outline"
        @click="onEdit"
      />
    </div>

    <form v-if="editing" class="space-y-3" @submit.prevent="onSave">
      <UFormField
        v-for="field in fields"
        :key="field"
        :label="t(`tasks.handoff.${field}`)"
        :hint="t('tasks.handoff.onePerLine')"
      >
        <UTextarea
          v-model="form[field]"
          :rows="2"
          autoresize
          class="w-full"
        />
      </UFormField>
      <div class="flex gap-2">
        <UButton type="submit" :label="t('common.save')" />
        <UButton
          :label="t('common.cancel')"
          color="neutral"
          variant="ghost"
          @click="editing = false"
        />
      </div>
    </form>

    <UCard v-else-if="handoff" variant="subtle" :ui="{ body: 'space-y-3 text-sm' }">
      <p class="text-muted">
        {{ t('tasks.handoff.by', { name: handoff.authorName ? (handoff.authorIsAgent ? `${handoff.authorName} (${t('common.agent')})` : handoff.authorName) : t('activity.formerUser'), date: d(new Date(handoff.updatedAt), { dateStyle: 'medium', timeStyle: 'short' }) }) }}
      </p>
      <template v-for="field in fields" :key="field">
        <div v-if="handoff[field].length">
          <p class="font-medium text-highlighted">
            {{ t(`tasks.handoff.${field}`) }}
          </p>
          <ul class="list-disc ps-5" :class="{ 'font-mono text-xs': field === 'files' }">
            <li v-for="(item, index) in handoff[field]" :key="index">
              {{ item }}
            </li>
          </ul>
        </div>
      </template>
    </UCard>

    <p v-else class="text-sm text-muted">
      {{ t('tasks.handoff.none') }}
    </p>
  </section>
</template>
