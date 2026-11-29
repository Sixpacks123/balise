<script setup lang="ts">
const props = defineProps<{ task: TaskItem }>()

const { t } = useI18n()
const blockers = computed(() => isBlocked(props.task) ? openBlockers(props.task) : [])
const label = computed(() => blockers.value.length > 1
  ? t('tasks.blockedBadge.many', { ref: blockers.value[0]!.ref, count: blockers.value.length - 1 })
  : t('tasks.blockedBadge.one', { ref: blockers.value[0]?.ref }))
</script>

<template>
  <UPopover v-if="blockers.length">
    <UBadge
      as="button"
      type="button"
      :label="label"
      icon="i-lucide-lock"
      color="warning"
      variant="subtle"
      size="sm"
      class="shrink-0 cursor-pointer"
      @click.stop
    />
    <template #content>
      <div class="max-w-sm space-y-1 p-2">
        <p class="px-2 text-xs text-muted">
          {{ t('tasks.dependencies.blockedBy') }}
        </p>
        <ul role="list">
          <li v-for="blocker in blockers" :key="blocker.id">
            <NuxtLink :to="taskPath(blocker.ref)" class="block space-y-1 rounded-md px-2 py-1.5 text-sm hover:bg-elevated">
              <span class="flex gap-2">
                <span class="shrink-0 text-muted">{{ blocker.ref }}</span>
                <span class="truncate text-highlighted">{{ blocker.title }}</span>
              </span>
              <span class="flex items-center gap-1.5">
                <TasksStatusBadge :status="blocker.status" size="sm" />
                <TasksDueDate v-if="blocker.dueDate" :date="blocker.dueDate" />
                <span v-else class="text-xs text-dimmed">{{ t('tasks.blockedBadge.noDueDate') }}</span>
              </span>
            </NuxtLink>
          </li>
        </ul>
      </div>
    </template>
  </UPopover>
</template>
