<script setup lang="ts">
const { invitations, cancel } = useInvitations()
const toast = useToast()
const { t, locale } = useI18n()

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
      :title="t('settings.members.pending')"
      :description="t('settings.members.pendingDescription')"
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
              {{ t(`roles.${invitation.role}`) }} · {{ new Date(invitation.expiresAt) < new Date() ? t('settings.members.expired') : t('settings.members.expires', { date: new Date(invitation.expiresAt).toLocaleDateString(locale) }) }}
            </p>
          </div>
          <UButton
            :label="t('common.cancel')"
            color="neutral"
            variant="ghost"
            @click="onCancel(invitation.id)"
          />
        </li>
      </ul>
    </UPageCard>
  </div>
</template>
