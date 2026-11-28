<script setup lang="ts">
import { motion } from 'motion-v'
import { labelColors, requiredStatusCategories, taskStatuses, type TaskStatus } from '#shared/schemas/tasks'

const props = defineProps<{ project: ProjectItem }>()

const { t } = useI18n()
const toast = useToast()
const { statuses, create, update, remove } = useProjectStatuses(() => props.project.id)

const colorItems = labelColors.map(color => ({ label: color, value: color, chip: { color } }))
const categoryItems = computed(() => taskStatuses.map(category => ({ ...metaItem(statusMeta[category]), value: category })))

async function run(action: () => Promise<unknown>) {
  try {
    await action()
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}

function rename(status: ProjectStatusItem, value: string) {
  const name = value.trim()
  if (name && name !== statusView(status).label) {
    run(() => update(status.id, { name }))
  }
}

/** Moves a status one step, between its neighbours. */
function move(index: number, step: -1 | 1) {
  const list = statuses.value
  const neighbour = list[index + step]
  if (!neighbour) {
    return
  }
  const beyond = list[index + 2 * step]?.position
  const position = beyond === undefined ? neighbour.position + step : (neighbour.position + beyond) / 2
  run(() => update(list[index]!.id, { position }))
}

/** The last status of a category every project needs cannot leave it. */
function isLastRequired(status: ProjectStatusItem) {
  return requiredStatusCategories.includes(status.category) && statuses.value.filter(item => item.category === status.category).length === 1
}

const newName = ref('')
const newCategory = ref<TaskStatus>('in_progress')

async function add() {
  const name = newName.value.trim()
  if (!name) return
  await run(() => create({ name, category: newCategory.value, color: defaultColor(newCategory.value) }))
  newName.value = ''
}

function defaultColor(category: TaskStatus) {
  return statuses.value.find(status => status.category === category)?.color ?? 'neutral'
}

const removing = ref<ProjectStatusItem>()
const replacementId = ref<string>()
const replacementItems = computed(() => statuses.value
  .filter(status => status.id !== removing.value?.id)
  .map(status => ({ ...metaItem(statusView(status)), value: status.id })))

function askRemove(status: ProjectStatusItem) {
  removing.value = status
  const others = statuses.value.filter(item => item.id !== status.id)
  replacementId.value = (others.find(item => item.category === status.category) ?? others[0])?.id
}

async function confirmRemove() {
  const status = removing.value
  if (!status) return
  await run(() => remove(status.id, replacementId.value))
  removing.value = undefined
}
</script>

<template>
  <UPageCard
    :title="t('projectSettings.statuses.title')"
    :description="t('projectSettings.statuses.description')"
    variant="subtle"
  >
    <ul role="list" class="space-y-2">
      <motion.li
        v-for="(status, index) in statuses"
        :key="status.id"
        layout
        :transition="{ type: 'spring', stiffness: 520, damping: 38 }"
        class="flex flex-wrap items-center gap-2"
      >
        <USelect
          :model-value="status.color"
          :items="colorItems"
          :icon="statusView(status).icon"
          :ui="{ leadingIcon: statusView(status).iconClass }"
          :aria-label="t('projectSettings.statuses.color')"
          class="w-32"
          @update:model-value="color => run(() => update(status.id, { color }))"
        />
        <UInput
          :model-value="statusView(status).label"
          :maxlength="40"
          :aria-label="t('projectSettings.statuses.name')"
          class="flex-1 min-w-40"
          @change="(event: Event) => rename(status, (event.target as HTMLInputElement).value)"
        />
        <USelect
          :model-value="status.category"
          :items="categoryItems"
          :disabled="isLastRequired(status)"
          :aria-label="t('projectSettings.statuses.category')"
          class="w-40"
          @update:model-value="(category: TaskStatus) => run(() => update(status.id, { category }))"
        />
        <UFieldGroup>
          <UButton
            icon="i-lucide-arrow-up"
            color="neutral"
            variant="outline"
            :disabled="index === 0"
            :aria-label="t('projectSettings.statuses.up')"
            @click="move(index, -1)"
          />
          <UButton
            icon="i-lucide-arrow-down"
            color="neutral"
            variant="outline"
            :disabled="index === statuses.length - 1"
            :aria-label="t('projectSettings.statuses.down')"
            @click="move(index, 1)"
          />
        </UFieldGroup>
        <UButton
          icon="i-lucide-trash-2"
          color="neutral"
          variant="ghost"
          :disabled="isLastRequired(status)"
          :aria-label="t('projectSettings.statuses.remove')"
          @click="askRemove(status)"
        />
      </motion.li>
    </ul>
    <form class="flex flex-wrap gap-2" @submit.prevent="add">
      <UInput
        v-model="newName"
        :placeholder="t('projectSettings.statuses.newName')"
        :maxlength="40"
        class="flex-1 min-w-40"
      />
      <USelect
        v-model="newCategory"
        :items="categoryItems"
        :aria-label="t('projectSettings.statuses.category')"
        class="w-40"
      />
      <UButton
        type="submit"
        :label="t('projectSettings.statuses.add')"
        icon="i-lucide-plus"
        color="neutral"
        variant="outline"
        :disabled="!newName.trim()"
      />
    </form>

    <UModal
      :open="!!removing"
      :title="t('projectSettings.statuses.removeTitle', { name: removing ? statusView(removing).label : '' })"
      :description="t('projectSettings.statuses.removeDescription')"
      @update:open="open => !open && (removing = undefined)"
    >
      <template #body>
        <UFormField :label="t('projectSettings.statuses.replacement')">
          <USelect v-model="replacementId" :items="replacementItems" class="w-full" />
        </UFormField>
      </template>
      <template #footer>
        <UButton
          :label="t('common.cancel')"
          color="neutral"
          variant="ghost"
          @click="removing = undefined"
        />
        <UButton
          :label="t('projectSettings.statuses.remove')"
          color="error"
          :disabled="!replacementId"
          @click="confirmRemove"
        />
      </template>
    </UModal>
  </UPageCard>
</template>
