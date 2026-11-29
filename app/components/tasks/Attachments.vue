<script setup lang="ts">
const props = defineProps<{ projectId: string, taskId: string }>()

const { t, locale } = useI18n()
const { run } = useToastAction()
const { canEdit } = usePermissions()
const { documents, upload, remove, fileUrl } = useDocuments(() => props.projectId)

const attachments = computed(() => documents.value.filter(document => document.taskId === props.taskId))

const dialog = useFileDialog({ multiple: true, reset: true })
dialog.onChange((files) => {
  if (files?.length) {
    run(() => upload([...files], { taskId: props.taskId }))
  }
})
</script>

<template>
  <section v-if="attachments.length || canEdit" class="space-y-3">
    <div class="flex items-center justify-between">
      <h2 class="font-display text-lg font-semibold text-highlighted">
        {{ t('tasks.attachments.title') }}
      </h2>
      <UButton
        v-if="canEdit"
        :label="t('tasks.attachments.add')"
        icon="i-lucide-paperclip"
        size="xs"
        color="neutral"
        variant="ghost"
        @click="dialog.open()"
      />
    </div>
    <ul v-if="attachments.length" role="list" class="divide-y divide-default rounded-md border border-default">
      <li v-for="attachment in attachments" :key="attachment.id" class="flex items-center gap-2 px-3 py-2 text-sm">
        <UIcon :name="fileIcon(attachment.versions[0]?.contentType ?? '')" class="size-4 shrink-0 text-muted" />
        <ULink
          :to="fileUrl(attachment.id)"
          external
          download
          class="truncate hover:underline"
        >
          {{ attachment.name }}
        </ULink>
        <span class="text-muted shrink-0">{{ fileSize(attachment.versions[0]?.size ?? 0, locale) }}</span>
        <UButton
          v-if="canEdit"
          icon="i-lucide-x"
          size="xs"
          color="neutral"
          variant="ghost"
          :aria-label="t('tasks.attachments.remove')"
          class="ms-auto"
          @click="run(() => remove(attachment.id))"
        />
      </li>
    </ul>
    <p v-else class="text-sm text-muted">
      {{ t('tasks.attachments.empty') }}
    </p>
  </section>
</template>
