<script setup lang="ts">
const props = defineProps<{ items: GitlabItem[] }>()

const { t, te } = useI18n()
const stateLabel = (state: string) => te(`gitlab.states.${state}`) ? t(`gitlab.states.${state}`) : state

const mergeRequests = computed(() => props.items
  .filter(item => item.kind === 'merge_request')
  .sort((a, b) => Number(b.state === 'opened') - Number(a.state === 'opened')))
// A merge request already shows its latest pipeline.
const others = computed(() => props.items.filter(item => item.kind !== 'merge_request'
  && !(item.kind === 'pipeline' && mergeRequests.value.some(m => item.ref === m.ref || item.ref === `refs/merge-requests/${m.externalId}/head`))))
</script>

<template>
  <section class="space-y-2">
    <h2 class="font-display text-lg font-semibold text-highlighted">
      GitLab
    </h2>
    <GitlabMergeRequest v-for="item in mergeRequests" :key="item.id" :merge-request="item" />
    <ul v-if="others.length" role="list" class="space-y-1 text-sm">
      <li v-for="item in others" :key="item.id" class="flex items-center gap-2">
        <UIcon :name="gitlabKindIcons[item.kind]" class="size-4 shrink-0 text-muted" />
        <span class="shrink-0 text-muted">{{ t(`gitlab.kinds.${item.kind}`) }} {{ gitlabRef(item) }}</span>
        <ULink :to="item.url" target="_blank" class="truncate text-highlighted">
          {{ item.title }}
        </ULink>
        <UBadge
          :label="stateLabel(item.state)"
          :color="gitlabStateColors[item.state] ?? 'neutral'"
          variant="subtle"
          size="sm"
        />
      </li>
    </ul>
  </section>
</template>
