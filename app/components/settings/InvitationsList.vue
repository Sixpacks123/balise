<script setup lang="ts">
const { invitations, cancel } = useInvitations()
const toast = useToast()

async function onCancel(id: string) {
  try {
    await cancel(id)
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}
</script>

<template>
  <div v-if="invitations.length">
    <UPageCard
      title="Pending invitations"
      description="People invited who have not joined yet."
      variant="naked"
      class="mb-4"
    />
    <UPageCard variant="subtle" :ui="{ container: 'p-0 sm:p-0 gap-y-0', wrapper: 'items-stretch' }">
      <ul role="list" class="divide-y divide-default">
        <li v-for="invitation in invitations" :key="invitation.id" class="flex items-center justify-between gap-3 py-3 px-4 sm:px-6">
          <div class="text-sm min-w-0">
            <p class="text-highlighted font-medium truncate">
              {{ invitation.email }}
            </p>
            <p class="text-muted">
              {{ invitation.role }} · {{ new Date(invitation.expiresAt) < new Date() ? 'expired' : `expires ${new Date(invitation.expiresAt).toLocaleDateString()}` }}
            </p>
          </div>
          <UButton
            label="Cancel"
            color="neutral"
            variant="ghost"
            @click="onCancel(invitation.id)"
          />
        </li>
      </ul>
    </UPageCard>
  </div>
</template>
