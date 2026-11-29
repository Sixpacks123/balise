<script setup lang="ts">
import { AnimatePresence, motion } from 'motion-v'
import type { IntakeStatus } from '#shared/schemas/intake'

const toast = useToast()
const { t, d } = useI18n()
const { canEdit, canComment } = usePermissions()

const status = ref<IntakeStatus>('pending')
const statusItems = computed(() => [
  { label: t('triage.tabs.pending'), icon: 'i-lucide-inbox', value: 'pending' },
  { label: t('triage.tabs.accepted'), icon: 'i-lucide-circle-check', value: 'accepted' },
  { label: t('triage.tabs.declined'), icon: 'i-lucide-circle-x', value: 'declined' }
])

const { requests, decline } = useIntake(status)

const createOpen = ref(false)
const accepting = ref<IntakeRequestItem>()

async function onDecline(request: IntakeRequestItem) {
  try {
    await decline(request.id)
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}

const emptyDescription = computed(() => t(canEdit.value ? 'triage.empty.member' : 'triage.empty.guest'))
const { docsAction } = useDocs()

function triaged(request: IntakeRequestItem) {
  const name = request.triagedByName ?? t('triage.formerUser')
  const date = d(new Date(request.triagedAt!))
  return t(request.status === 'accepted' ? 'triage.triagedAccepted' : 'triage.triagedDeclined', { name, date })
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <UTabs
        v-model="status"
        :items="statusItems"
        :content="false"
        size="xs"
        variant="link"
        color="secondary"
      />
      <UButton
        v-if="canComment"
        :label="t('triage.newRequest')"
        icon="i-lucide-plus"
        color="secondary"
        @click="createOpen = true"
      />
    </div>

    <UEmpty
      v-if="!requests.length"
      icon="i-lucide-inbox"
      :title="t(`triage.empty.${status}`)"
      :description="status === 'pending' ? emptyDescription : undefined"
      :actions="status === 'pending' ? [docsAction('/utilisation/boite-de-tri')] : undefined"
    />

    <AnimatePresence v-else as="ul" class="divide-y divide-default overflow-hidden rounded-xl border border-default">
      <motion.li
        v-for="(request, index) in requests"
        :key="request.id"
        v-bind="listItem(index)"
        class="flex flex-wrap items-start gap-3 px-4 py-3"
      >
        <div class="min-w-0 flex-1">
          <p class="flex flex-wrap items-center gap-2 font-medium text-highlighted">
            {{ request.title }}
            <UBadge
              v-if="request.kind"
              :label="t(`triage.kinds.${request.kind}`)"
              :color="request.kind === 'bug' ? 'error' : request.kind === 'question' ? 'info' : 'secondary'"
              variant="subtle"
              size="sm"
            />
          </p>
          <p v-if="request.description" class="mt-1 line-clamp-3 whitespace-pre-line text-sm text-muted">
            {{ request.description }}
          </p>
          <p class="mt-1 text-xs text-dimmed">
            <template v-if="request.formId">
              {{ t('triage.fromForm', { form: request.formTitle }) }}<template v-if="request.contactEmail">
                · {{ request.contactEmail }}
              </template>
            </template>
            <template v-else>
              {{ request.authorName ?? t('triage.formerUser') }}
            </template>
            · {{ d(new Date(request.createdAt)) }}
            <template v-if="request.triagedAt">
              · {{ triaged(request) }}
            </template>
          </p>
        </div>

        <div v-if="request.status === 'pending' && canEdit" class="flex gap-2">
          <UButton
            :label="t('triage.decline')"
            icon="i-lucide-x"
            color="neutral"
            variant="ghost"
            @click="onDecline(request)"
          />
          <UButton :label="t('triage.accept')" icon="i-lucide-check" @click="accepting = request" />
        </div>
        <UButton
          v-else-if="request.taskRef"
          :label="request.taskRef"
          icon="i-lucide-square-check"
          color="neutral"
          variant="subtle"
          :to="taskPath(request.taskRef)"
        />
      </motion.li>
    </AnimatePresence>

    <IntakeCreateModal v-model:open="createOpen" />
    <IntakeAcceptModal :request="accepting" @close="accepting = undefined" />
  </div>
</template>
