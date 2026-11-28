<script setup lang="ts">
import { AnimatePresence, motion } from 'motion-v'

defineProps<{ projects: Overview['byProject'] }>()
const { t } = useI18n()
const emit = defineEmits<{ open: [workspaceId: string, path: string] }>()
</script>

<template>
  <UPageCard
    :title="t('home.projects.title')"
    :description="t('home.projects.description')"
    variant="subtle"
    :ui="{ container: 'gap-y-3' }"
  >
    <p v-if="!projects.length" class="text-sm text-muted">
      {{ t('home.projects.empty') }}
    </p>
    <AnimatePresence
      v-else
      as="ul"
      role="list"
      class="space-y-3"
    >
      <motion.li v-for="(project, index) in projects" :key="`${project.workspaceId}-${project.key}`" v-bind="listItem(index)">
        <button type="button" class="w-full space-y-1.5 text-start" @click="emit('open', project.workspaceId, `/projects/${project.key}`)">
          <span class="flex items-center justify-between gap-2 text-sm">
            <span class="truncate font-medium text-highlighted">{{ project.name }}</span>
            <span class="shrink-0 text-muted">{{ project.done }}/{{ project.open + project.done }}</span>
          </span>
          <UProgress :model-value="project.done" :max="Math.max(project.open + project.done, 1)" size="sm" />
          <span class="block text-xs text-dimmed">{{ project.workspaceName }} · {{ project.key }}</span>
        </button>
      </motion.li>
    </AnimatePresence>
  </UPageCard>
</template>
