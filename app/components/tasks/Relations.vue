<script setup lang="ts">
const props = defineProps<{ taskId: string }>()

const { t } = useI18n()
const toast = useToast()
const { canEdit } = usePermissions()
const { relations, relate, unrelate, markDuplicate } = useTaskRelations(() => props.taskId)
const { tasks } = useTasks('all')

const linked = computed(() => new Set([props.taskId, ...relations.value.related.map(task => task.id), relations.value.duplicateOf?.id]))
const candidates = computed(() => tasks.value
  .filter(task => !linked.value.has(task.id))
  .map(task => ({ label: `${task.ref} ${task.title}`, value: task.id })))

const original = ref<{ label: string, value: string }>()
const confirmOpen = computed({
  get: () => !!original.value,
  set: (open) => {
    if (!open) original.value = undefined
  }
})

async function run(action: () => Promise<unknown>) {
  try {
    await action()
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}

async function confirmDuplicate() {
  const id = original.value!.value
  original.value = undefined
  await run(() => markDuplicate(id))
}
</script>

<template>
  <UFormField :label="t('tasks.relations.title')">
    <div class="space-y-2">
      <UAlert
        v-if="relations.duplicateOf"
        color="warning"
        variant="subtle"
        icon="i-lucide-copy"
        :title="t('tasks.relations.duplicateOf', { ref: relations.duplicateOf.ref })"
        :actions="canEdit ? [{ label: t('tasks.relations.unmark'), color: 'neutral', variant: 'ghost', size: 'xs', onClick: () => run(() => unrelate(relations.duplicateOf!.id)) }] : []"
      >
        <template #description>
          <NuxtLink :to="taskPath(relations.duplicateOf.ref)" class="hover:underline">
            {{ relations.duplicateOf.title }}
          </NuxtLink>
        </template>
      </UAlert>

      <ul v-if="relations.related.length || relations.duplicates.length" role="list" class="space-y-1 text-sm">
        <li v-for="task in relations.related" :key="task.id" class="flex items-center gap-2">
          <UIcon name="i-lucide-link-2" class="size-4 text-muted shrink-0" />
          <NuxtLink :to="taskPath(task.ref)" class="truncate hover:underline">
            <span class="text-muted">{{ task.ref }}</span> {{ task.title }}
          </NuxtLink>
          <UButton
            v-if="canEdit"
            icon="i-lucide-x"
            size="xs"
            color="neutral"
            variant="ghost"
            :aria-label="t('tasks.relations.remove')"
            class="ms-auto"
            @click="run(() => unrelate(task.id))"
          />
        </li>
        <li v-for="task in relations.duplicates" :key="task.id" class="flex items-center gap-2">
          <UIcon name="i-lucide-copy" class="size-4 text-muted shrink-0" />
          <NuxtLink :to="taskPath(task.ref)" class="truncate hover:underline">
            {{ t('tasks.relations.duplicate', { ref: task.ref }) }}
          </NuxtLink>
        </li>
      </ul>

      <template v-if="canEdit">
        <USelectMenu
          :items="candidates"
          :model-value="undefined"
          value-key="value"
          :placeholder="t('tasks.relations.relate')"
          icon="i-lucide-link-2"
          class="w-full"
          @update:model-value="(id: string) => run(() => relate(id))"
        />
        <USelectMenu
          v-if="!relations.duplicateOf"
          v-model="original"
          :items="candidates"
          :placeholder="t('tasks.relations.markDuplicate')"
          icon="i-lucide-copy"
          class="w-full"
        />
      </template>
    </div>

    <UModal v-model:open="confirmOpen" :title="t('tasks.relations.confirmTitle', { name: original?.label ?? '' })" :description="t('tasks.relations.confirmDescription')">
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton
            :label="t('common.cancel')"
            color="neutral"
            variant="ghost"
            @click="confirmOpen = false"
          />
          <UButton :label="t('tasks.relations.markDuplicate')" color="warning" @click="confirmDuplicate" />
        </div>
      </template>
    </UModal>
  </UFormField>
</template>
