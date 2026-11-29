<script setup lang="ts">
import type { TimelineItem } from '@nuxt/ui'
import type { TaskStatus } from '#shared/schemas/tasks'

const props = defineProps<{ task: TaskItem }>()

const toast = useToast()
const { t, te, d, locale } = useI18n()
const { user } = useUserSession()
const { canComment, canManage } = usePermissions()
const { comments, add, remove } = useTaskComments(() => props.task.id)
const { entries } = useTaskActivity(() => props.task.id)
const duration = useDuration()

function describe(entry: typeof entries.value[number]) {
  const actor = entry.data.source === 'gitlab' ? 'GitLab' : entry.actorName ? (entry.actorIsAgent ? `${entry.actorName} (${t('common.agent')})` : entry.actorName) : t('activity.someone')
  if (entry.action === 'gitlab_issue_linked' || entry.action === 'gitlab_issue_unlinked') {
    return t(`tasks.timeline.${entry.action === 'gitlab_issue_linked' ? 'gitlabLinked' : 'gitlabUnlinked'}`, { actor, iid: entry.data.iid })
  }
  if (entry.action === 'gitlab_conflict') {
    return t('tasks.timeline.gitlabConflict', { fields: (entry.data.conflicts as { field: string }[] | undefined ?? []).map(conflict => t(`tasks.timeline.fields.${conflict.field}`)).join(', ') })
  }
  if (entry.action === 'created') {
    return t('tasks.timeline.created', { actor })
  }
  if (entry.action === 'related' || entry.action === 'unrelated' || entry.action === 'marked_duplicate') {
    return t(`tasks.timeline.${entry.action}`, { actor, other: entry.data.other ?? entry.data.original })
  }
  if (entry.action.startsWith('time_')) {
    return t(`tasks.timeline.${entry.action}`, { actor, duration: duration(Number(entry.data.minutes)), date: d(new Date(`${entry.data.date}T00:00:00`), { day: 'numeric', month: 'short' }) })
  }
  if (entry.action === 'approval_decided') {
    return t(`tasks.timeline.approval_${entry.data.decision === 'approved' ? 'approved' : 'rejected'}`, { actor })
  }
  if (entry.action.startsWith('approval_')) {
    return t(`tasks.timeline.${entry.action}`, { actor })
  }
  if (entry.data.approvalOverridden) {
    return t('tasks.timeline.doneWithoutApproval', { actor })
  }
  if (entry.data.status) {
    return t('tasks.timeline.moved', { actor, status: statusMeta[entry.data.status as TaskStatus]?.label ?? entry.data.status })
  }
  const fields = (entry.data.fields as string[] | undefined ?? []).filter(field => te(`tasks.timeline.fields.${field}`)).map(field => t(`tasks.timeline.fields.${field}`))
  return fields.length ? t('tasks.timeline.changed', { actor, fields: fields.join(', ') }) : t('tasks.timeline.updated', { actor })
}

type Item = TimelineItem & { at: number } & ({ slot?: undefined } | { slot: 'comment', commentId: string, authorId: string | null, body: string })

const items = computed<Item[]>(() => [
  ...entries.value.map(entry => ({
    at: new Date(entry.createdAt).getTime(),
    title: describe(entry),
    date: new Date(entry.createdAt).toLocaleString(locale.value),
    icon: entry.actorIsAgent ? 'i-lucide-bot' : entry.action.startsWith('gitlab_') || entry.data.source === 'gitlab' ? 'i-lucide-gitlab' : entry.action.startsWith('approval_') ? 'i-lucide-stamp' : entry.action.startsWith('time_') ? 'i-lucide-timer' : entry.data.status ? statusMeta[entry.data.status as TaskStatus]?.icon : entry.action === 'created' ? 'i-lucide-plus' : 'i-lucide-pencil'
  })),
  ...comments.value.map(comment => ({
    at: new Date(comment.createdAt).getTime(),
    title: comment.authorName ? (comment.authorIsAgent ? `${comment.authorName} (${t('common.agent')})` : comment.authorName) : t('tasks.timeline.formerMember'),
    date: new Date(comment.createdAt).toLocaleString(locale.value),
    icon: comment.authorIsAgent ? 'i-lucide-bot' : 'i-lucide-message-square',
    slot: 'comment' as const,
    commentId: comment.id,
    authorId: comment.authorId,
    body: comment.body
  }))
].sort((a, b) => a.at - b.at))

const newComment = ref('')

async function onComment() {
  try {
    await add(newComment.value)
    newComment.value = ''
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}

async function onRemove(id: string) {
  try {
    await remove(id)
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}
</script>

<template>
  <section class="space-y-4">
    <h2 class="font-display text-lg font-semibold text-highlighted">
      {{ t('activity.title') }}
    </h2>
    <UTimeline
      :items="items"
      color="neutral"
      size="xs"
      :ui="{ wrapper: 'w-full min-w-0' }"
    >
      <template #comment-description="{ item }">
        <div class="mt-1 rounded-md border border-default px-4 py-2 text-default">
          <TasksMarkdown :value="item.body" />
        </div>
      </template>
      <template #comment-title="{ item }">
        <div class="flex items-center justify-between gap-2">
          <span>{{ item.title }}</span>
          <UButton
            v-if="canComment && (canManage || item.authorId === user?.id)"
            icon="i-lucide-trash"
            size="xs"
            color="neutral"
            variant="ghost"
            :aria-label="t('tasks.comments.delete')"
            @click="onRemove(item.commentId)"
          />
        </div>
      </template>
    </UTimeline>
    <form
      v-if="canComment"
      id="task-comment"
      class="space-y-2"
      @submit.prevent="onComment"
    >
      <TasksEditor v-model="newComment" :placeholder="t('tasks.comments.placeholder')" />
      <UButton type="submit" :label="t('tasks.comments.submit')" :disabled="!newComment.trim()" />
    </form>
  </section>
</template>
