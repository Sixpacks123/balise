<script setup lang="ts">
const props = defineProps<{ task: Pick<TaskItem, 'status' | 'blockedBy'> }>()

const { t } = useI18n()
const blockers = computed(() => activeBlockers(props.task))
const label = computed(() => {
  const [first, ...others] = blockers.value
  return others.length ? t('tasks.blockedByMore', { ref: first!.ref, count: others.length }) : t('tasks.blockedBy', { ref: first?.ref })
})
</script>

<template>
  <UPopover v-if="blockers.length" mode="hover">
    <UBadge
      :label="label"
      icon="i-lucide-lock"
      color="warning"
      variant="subtle"
      size="sm"
    />
    <template #content>
      <ul role="list" class="max-w-md divide-y divide-default">
        <li v-for="blocker in blockers" :key="blocker.id">
          <TasksLinkedTask :task="blocker" due />
        </li>
      </ul>
    </template>
  </UPopover>
</template>
