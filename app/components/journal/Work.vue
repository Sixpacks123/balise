<script setup lang="ts">
defineProps<{ work: Pick<TeamJournal['members'][number], 'tasks' | 'mergeRequests' | 'commits'> }>()

const { t } = useI18n()
</script>

<template>
  <ul class="space-y-1.5 text-sm">
    <li v-for="task in work.tasks" :key="task.ref" class="flex flex-wrap items-center gap-x-2 gap-y-1">
      <UIcon name="i-lucide-square-check" class="size-4 shrink-0 text-muted" />
      <ULink :to="taskPath(task.ref)" class="flex min-w-0 items-center gap-1.5">
        <span class="shrink-0 text-muted">{{ task.ref }}</span>
        <span class="truncate text-highlighted">{{ task.title }}</span>
      </ULink>
      <UBadge
        v-for="action in task.actions"
        :key="action"
        :label="t(`journal.actions.task.${action}`)"
        color="neutral"
        variant="soft"
        size="sm"
      />
    </li>
    <li v-for="mergeRequest in work.mergeRequests" :key="mergeRequest.iid" class="flex flex-wrap items-center gap-x-2 gap-y-1">
      <UIcon name="i-lucide-git-pull-request" class="size-4 shrink-0 text-muted" />
      <ULink :to="mergeRequest.url" target="_blank" class="flex min-w-0 items-center gap-1.5">
        <span class="shrink-0 text-muted">!{{ mergeRequest.iid }}</span>
        <span class="truncate text-highlighted">{{ mergeRequest.title }}</span>
      </ULink>
      <UBadge
        v-for="action in mergeRequest.actions"
        :key="action"
        :label="t(`journal.actions.mergeRequest.${action}`)"
        :color="action === 'merged' ? 'success' : 'info'"
        variant="soft"
        size="sm"
      />
    </li>
    <li v-for="commit in work.commits" :key="commit.sha" class="flex flex-wrap items-center gap-x-2 gap-y-1">
      <UIcon name="i-lucide-git-commit-horizontal" class="size-4 shrink-0 text-muted" />
      <ULink :to="commit.url" target="_blank" class="flex min-w-0 items-center gap-1.5">
        <code class="shrink-0 text-muted">{{ commit.sha }}</code>
        <span class="truncate text-highlighted">{{ commit.title }}</span>
      </ULink>
      <span v-if="commit.branch" class="text-muted">{{ commit.branch }}</span>
    </li>
  </ul>
</template>
