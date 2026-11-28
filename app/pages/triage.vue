<script setup lang="ts">
import type { IntakeStatus } from '#shared/schemas/intake'

const toast = useToast()
const { canEdit, canComment } = usePermissions()

const status = ref<IntakeStatus>('pending')
const statusItems = [
  { label: 'Pending', icon: 'i-lucide-inbox', value: 'pending' },
  { label: 'Accepted', icon: 'i-lucide-circle-check', value: 'accepted' },
  { label: 'Declined', icon: 'i-lucide-circle-x', value: 'declined' }
]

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

const emptyDescription = computed(() => canEdit.value
  ? 'Requests sent by members and guests land here, until someone turns them into tasks.'
  : 'Send a request: a member will turn it into a task of the right project.')
</script>

<template>
  <UDashboardPanel id="triage">
    <template #header>
      <UDashboardNavbar title="Triage">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>
        <template #right>
          <NotificationsButton />
          <UButton
            v-if="canComment"
            label="New request"
            icon="i-lucide-plus"
            @click="createOpen = true"
          />
        </template>
      </UDashboardNavbar>

      <UDashboardToolbar>
        <template #left>
          <UTabs
            v-model="status"
            :items="statusItems"
            :content="false"
            size="xs"
          />
        </template>
      </UDashboardToolbar>
    </template>

    <template #body>
      <UEmpty
        v-if="!requests.length"
        icon="i-lucide-inbox"
        :title="status === 'pending' ? 'Nothing to triage' : `No ${status} request`"
        :description="status === 'pending' ? emptyDescription : undefined"
      />

      <ul v-else class="divide-y divide-default rounded-md border border-default">
        <li
          v-for="request in requests"
          :key="request.id"
          class="flex flex-wrap items-start gap-3 px-4 py-3"
        >
          <div class="min-w-0 flex-1">
            <p class="font-medium text-highlighted">
              {{ request.title }}
            </p>
            <p v-if="request.description" class="mt-1 line-clamp-3 whitespace-pre-line text-sm text-muted">
              {{ request.description }}
            </p>
            <p class="mt-1 text-xs text-dimmed">
              {{ request.authorName ?? 'A former user' }} · {{ new Date(request.createdAt).toLocaleDateString() }}
              <template v-if="request.triagedAt">
                · {{ request.status }} by {{ request.triagedByName ?? 'a former user' }} on {{ new Date(request.triagedAt).toLocaleDateString() }}
              </template>
            </p>
          </div>

          <div v-if="request.status === 'pending' && canEdit" class="flex gap-2">
            <UButton
              label="Decline"
              color="neutral"
              variant="ghost"
              @click="onDecline(request)"
            />
            <UButton label="Accept" icon="i-lucide-check" @click="accepting = request" />
          </div>
          <UButton
            v-else-if="request.taskRef"
            :label="request.taskRef"
            icon="i-lucide-square-check"
            color="neutral"
            variant="subtle"
            :to="{ path: '/tasks', query: { task: request.taskRef } }"
          />
        </li>
      </ul>

      <IntakeCreateModal v-model:open="createOpen" />
      <IntakeAcceptModal :request="accepting" @close="accepting = undefined" />
    </template>
  </UDashboardPanel>
</template>
