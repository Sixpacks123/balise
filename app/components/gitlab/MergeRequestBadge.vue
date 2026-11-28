<script setup lang="ts">
const props = defineProps<{ mergeRequest: TaskMergeRequest }>()

const { t } = useI18n()
const state = computed(() => mergeRequestState(props.mergeRequest))
const colors: Record<string, string> = { opened: 'text-info', merged: 'text-success', draft: 'text-muted', closed: 'text-dimmed' }
</script>

<template>
  <UTooltip :text="`${t('gitlab.kinds.merge_request')} !${mergeRequest.externalId} · ${t(`gitlab.states.${state}`)}`">
    <ULink
      :to="mergeRequest.url"
      target="_blank"
      draggable="false"
      class="inline-flex items-center gap-1 text-xs text-muted"
      @click.stop
    >
      <UIcon name="i-lucide-git-pull-request" class="size-3.5" :class="colors[state] ?? 'text-muted'" />
      !{{ mergeRequest.externalId }}
      <UIcon v-if="mergeRequest.pipeline && mergeRequest.state === 'opened'" v-bind="pipelineIcon(mergeRequest.pipeline.status)" />
    </ULink>
  </UTooltip>
</template>
