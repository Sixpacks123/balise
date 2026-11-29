<script setup lang="ts">
const props = defineProps<{ task: Pick<TaskItem, 'blockedBy'> }>()

const { t } = useI18n()
const blockers = computed(() => openBlockers(props.task))
</script>

<template>
  <UPopover v-if="blockers.length" mode="hover">
    <UBadge
      :label="t('tasks.blockedBy', { refs: blockers.map(blocker => blocker.ref).join(', ') })"
      icon="i-lucide-lock"
      color="warning"
      variant="subtle"
      size="sm"
    />
    <template #content>
      <ul role="list" class="divide-y divide-default text-sm">
        <li v-for="blocker in blockers" :key="blocker.id">
          <NuxtLink :to="taskPath(blocker.ref)" class="flex items-center gap-2 px-3 py-2 hover:bg-elevated/50">
            <UIcon :name="statusMeta[blocker.status].icon" class="size-4 shrink-0" :class="statusMeta[blocker.status].iconClass" />
            <span class="text-muted shrink-0">{{ blocker.ref }}</span>
            <span class="truncate max-w-60">{{ blocker.title }}</span>
            <TasksDueDate v-if="blocker.dueDate" :date="blocker.dueDate" />
            <span v-else class="text-dimmed shrink-0">{{ t('tasks.noDueDate') }}</span>
          </NuxtLink>
        </li>
      </ul>
    </template>
  </UPopover>
</template>
