<script setup lang="ts">
const props = defineProps<{
  mergeRequest: Pick<GitlabItem, 'externalId' | 'title' | 'state' | 'draft' | 'url' | 'ref' | 'targetBranch' | 'author' | 'reviewers' | 'mergeStatus' | 'pipeline' | 'openedAt'>
}>()

const { t, te, locale } = useI18n()
const toast = useToast()

const state = computed(() => mergeRequestState(props.mergeRequest))
const pipelineLabel = (status: string) => te(`gitlab.pipelineStatus.${status}`) ? t(`gitlab.pipelineStatus.${status}`) : status
const age = computed(() => props.mergeRequest.openedAt ? daysSince(props.mergeRequest.openedAt) : null)
const stale = computed(() => props.mergeRequest.state === 'opened' && age.value !== null && age.value >= staleMergeRequestDays)
const openedLabel = computed(() => age.value === null ? null : new Intl.RelativeTimeFormat(locale.value, { numeric: 'auto' }).format(-age.value, 'day'))
const showMergeStatus = computed(() => props.mergeRequest.state === 'opened' && !!props.mergeRequest.mergeStatus && props.mergeRequest.mergeStatus in mergeStatusColors)

async function copyBranch() {
  if (!props.mergeRequest.ref) return
  await navigator.clipboard.writeText(props.mergeRequest.ref)
  toast.add({ title: t('gitlab.mergeRequest.branchCopied', { branch: props.mergeRequest.ref }), color: 'success' })
}
</script>

<template>
  <div class="space-y-2 rounded-md border border-default p-3">
    <div class="flex items-start gap-2">
      <UIcon name="i-lucide-git-pull-request" class="mt-0.5 size-4 shrink-0 text-muted" />
      <div class="min-w-0 flex-1">
        <p class="text-xs text-muted">
          {{ t('gitlab.kinds.merge_request') }} !{{ mergeRequest.externalId }}<template v-if="mergeRequest.author">
            · @{{ mergeRequest.author }}
          </template><template v-if="openedLabel">
            · {{ t('gitlab.mergeRequest.opened', { when: openedLabel }) }}
          </template>
        </p>
        <ULink :to="mergeRequest.url" target="_blank" class="font-medium text-highlighted">
          {{ mergeRequest.title }}
          <UIcon name="i-lucide-arrow-up-right" class="size-3.5 align-middle text-muted" />
        </ULink>
      </div>
      <UBadge
        v-if="stale"
        :label="t('gitlab.mergeRequest.stale', { days: age })"
        icon="i-lucide-hourglass"
        color="warning"
        variant="subtle"
        size="sm"
      />
      <UBadge
        :label="t(`gitlab.states.${state}`)"
        :color="state === 'draft' ? 'neutral' : gitlabStateColors[state] ?? 'neutral'"
        variant="subtle"
        size="sm"
      />
    </div>

    <div class="flex flex-wrap items-center gap-x-4 gap-y-2 ps-6 text-sm text-muted">
      <span v-if="mergeRequest.ref" class="flex min-w-0 items-center gap-1.5">
        <UIcon name="i-lucide-git-branch" class="size-4 shrink-0" />
        <span class="truncate font-mono text-xs">{{ mergeRequest.ref }}</span>
        <template v-if="mergeRequest.targetBranch">
          <UIcon name="i-lucide-arrow-right" class="size-3 shrink-0" />
          <span class="truncate font-mono text-xs">{{ mergeRequest.targetBranch }}</span>
        </template>
        <UButton
          icon="i-lucide-copy"
          size="xs"
          color="neutral"
          variant="ghost"
          :aria-label="t('gitlab.mergeRequest.copyBranch')"
          @click="copyBranch"
        />
      </span>
      <ULink
        v-if="mergeRequest.pipeline"
        :to="mergeRequest.pipeline.url"
        target="_blank"
        class="flex items-center gap-1.5"
      >
        <UIcon v-bind="pipelineIcon(mergeRequest.pipeline.status)" />
        {{ t('gitlab.mergeRequest.pipeline', { status: pipelineLabel(mergeRequest.pipeline.status) }) }}
      </ULink>
      <UBadge
        v-if="showMergeStatus"
        :label="t(`gitlab.mergeStatus.${mergeRequest.mergeStatus}`)"
        :color="mergeStatusColors[mergeRequest.mergeStatus!]"
        variant="outline"
        size="sm"
      />
      <span v-if="mergeRequest.reviewers.length" class="flex items-center gap-1.5">
        {{ t('gitlab.mergeRequest.reviewers') }}
        <UTooltip v-for="person in mergeRequest.reviewers" :key="person.id" :text="`${person.name} (@${person.username})`">
          <UAvatar :alt="person.name" size="2xs" />
        </UTooltip>
      </span>
      <span v-else-if="mergeRequest.state === 'opened'">{{ t('gitlab.mergeRequest.noReviewer') }}</span>
    </div>
    <slot />
  </div>
</template>
