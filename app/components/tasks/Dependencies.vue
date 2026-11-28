<script setup lang="ts">
const props = defineProps<{ task: TaskItem }>()

const lateBlockers = computed(() => {
  const due = props.task.dueDate
  return due ? openBlockers(props.task).filter(blocker => blocker.dueDate && blocker.dueDate > due) : []
})
</script>

<template>
  <section v-if="task.blockedBy.length || task.blocks.length" class="space-y-3">
    <h2 class="font-medium text-highlighted">
      Dependencies
    </h2>
    <UAlert
      v-for="blocker in lateBlockers"
      :key="blocker.id"
      color="warning"
      variant="subtle"
      icon="i-lucide-triangle-alert"
      :title="`${blocker.ref} is due ${blocker.dueDate}, after this task.`"
    />
    <div v-for="group in [{ label: 'Blocked by', items: task.blockedBy }, { label: 'Blocks', items: task.blocks }]" :key="group.label">
      <template v-if="group.items.length">
        <p class="text-sm text-muted mb-1">
          {{ group.label }}
        </p>
        <ul role="list" class="divide-y divide-default rounded-md border border-default">
          <li v-for="item in group.items" :key="item.id">
            <NuxtLink :to="taskPath(item.ref)" class="flex items-center gap-2 px-3 py-2 text-sm hover:bg-elevated/50">
              <UIcon :name="statusMeta[item.status].icon" class="size-4 text-muted shrink-0" />
              <span class="text-muted shrink-0">{{ item.ref }}</span>
              <span class="truncate">{{ item.title }}</span>
            </NuxtLink>
          </li>
        </ul>
      </template>
    </div>
  </section>
</template>
