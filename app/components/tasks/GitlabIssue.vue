<script setup lang="ts">
const props = defineProps<{ taskId: string }>()

const { t } = useI18n()
const toast = useToast()
const { canEdit } = usePermissions()
const { issue, twoWay, creating, openMergeRequest, createIssue, linkIssue, unlinkIssue, createMergeRequest } = useTaskGitlab(() => props.taskId)

const iid = ref<number>()
const busy = ref(false)

async function run(action: () => Promise<void>) {
  busy.value = true
  try {
    await action()
    iid.value = undefined
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
  busy.value = false
}

async function onMergeRequest() {
  await run(async () => {
    const mergeRequest = await createMergeRequest()
    toast.add({ title: t('tasks.gitlabIssue.mergeRequestCreated', { branch: mergeRequest.branch }), color: 'success' })
  })
}
</script>

<template>
  <UFormField v-if="twoWay" :label="t('tasks.gitlabIssue.label')" :description="t('tasks.gitlabIssue.description')">
    <div v-if="issue" class="flex items-center gap-2 text-sm">
      <UIcon name="i-simple-icons-gitlab" class="size-4 text-muted" />
      <ULink :to="issue.url" target="_blank">
        {{ t('gitlab.kinds.issue') }} #{{ issue.iid }}
      </ULink>
      <UBadge
        v-if="issue.lastError"
        :label="t('tasks.gitlabIssue.error')"
        color="error"
        variant="subtle"
        size="sm"
        :title="issue.lastError"
      />
      <UBadge
        v-else-if="issue.pending"
        :label="t('tasks.gitlabIssue.pending')"
        color="warning"
        variant="subtle"
        size="sm"
      />
      <UButton
        v-if="canEdit"
        icon="i-lucide-unlink"
        size="xs"
        color="neutral"
        variant="ghost"
        :aria-label="t('tasks.gitlabIssue.unlink')"
        :loading="busy"
        @click="run(unlinkIssue)"
      />
    </div>
    <div v-else-if="creating" class="flex items-center gap-2 text-sm text-muted">
      <UIcon name="i-simple-icons-gitlab" class="size-4" />
      {{ t('tasks.gitlabIssue.creating') }}
      <UBadge
        v-if="creating.lastError"
        :label="t('tasks.gitlabIssue.error')"
        color="error"
        variant="subtle"
        size="sm"
        :title="creating.lastError"
      />
    </div>
    <div v-else-if="canEdit" class="space-y-2">
      <UButton
        :label="t('tasks.gitlabIssue.create')"
        icon="i-lucide-plus"
        size="sm"
        color="neutral"
        variant="outline"
        :loading="busy"
        @click="run(createIssue)"
      />
      <form class="flex items-center gap-2" @submit.prevent="iid && run(() => linkIssue(iid!))">
        <UInputNumber
          v-model="iid"
          :min="1"
          :placeholder="t('tasks.gitlabIssue.number')"
          size="sm"
          class="flex-1"
        />
        <UButton
          type="submit"
          :label="t('tasks.gitlabIssue.link')"
          size="sm"
          color="neutral"
          variant="outline"
          :disabled="!iid"
          :loading="busy"
        />
      </form>
    </div>
    <p v-else class="text-sm text-muted">
      {{ t('tasks.gitlabIssue.none') }}
    </p>
    <ULink
      v-if="openMergeRequest"
      :to="openMergeRequest.url"
      target="_blank"
      class="mt-2 flex items-center gap-2 text-sm"
    >
      <UIcon name="i-lucide-git-pull-request" class="size-4 text-muted" />
      {{ t('gitlab.kinds.merge_request') }} !{{ openMergeRequest.externalId }}
    </ULink>
    <UButton
      v-else-if="canEdit"
      :label="t('tasks.gitlabIssue.createMergeRequest')"
      icon="i-lucide-git-branch"
      size="sm"
      color="neutral"
      variant="outline"
      class="mt-2"
      :loading="busy"
      @click="onMergeRequest"
    />
  </UFormField>
</template>
