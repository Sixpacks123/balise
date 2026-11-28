<script setup lang="ts">
defineProps<{ projects: Overview['byProject'] }>()
const emit = defineEmits<{ open: [workspaceId: string, path: string] }>()
</script>

<template>
  <UPageCard
    title="My projects"
    description="Progress of the tasks assigned to me."
    variant="subtle"
    :ui="{ container: 'gap-y-3' }"
  >
    <p v-if="!projects.length" class="text-sm text-muted">
      No task assigned yet.
    </p>
    <ul v-else role="list" class="space-y-3">
      <li v-for="project in projects" :key="`${project.workspaceId}-${project.key}`">
        <button type="button" class="w-full space-y-1.5 text-start" @click="emit('open', project.workspaceId, `/projects/${project.key}`)">
          <span class="flex items-center justify-between gap-2 text-sm">
            <span class="truncate font-medium text-highlighted">{{ project.name }}</span>
            <span class="shrink-0 text-muted">{{ project.done }}/{{ project.open + project.done }}</span>
          </span>
          <UProgress :model-value="project.done" :max="Math.max(project.open + project.done, 1)" size="sm" />
          <span class="block text-xs text-dimmed">{{ project.workspaceName }} · {{ project.key }}</span>
        </button>
      </li>
    </ul>
  </UPageCard>
</template>
