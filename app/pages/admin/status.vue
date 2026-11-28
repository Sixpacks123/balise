<script setup lang="ts">
const { status, sendTestEmail } = useAdminStatus()
const { t, d } = useI18n()
const toast = useToast()

const rows = computed(() => {
  const value = status.value
  if (!value) return []
  const migrationsOk = value.migrations.applied !== null && value.migrations.applied === value.migrations.available
  return [
    { label: t('admin.status.appUrl'), ok: !!value.appUrl, detail: value.appUrl ?? t('admin.status.appUrlMissing') },
    { label: t('admin.status.smtp'), ok: value.smtp.configured, detail: value.smtp.configured ? t('admin.status.smtpFrom', { from: value.smtp.from }) : t('admin.status.smtpMissing') },
    {
      label: t('admin.status.gitlab'),
      ok: value.gitlab.configured,
      detail: value.gitlab.configured
        ? t('admin.status.gitlabDetail', { url: value.gitlab.url, count: value.gitlab.linkedProjects, sync: value.gitlab.lastSyncedAt ? d(new Date(value.gitlab.lastSyncedAt), { dateStyle: 'medium', timeStyle: 'short' }) : t('admin.status.never') })
        : t('admin.status.gitlabMissing')
    },
    { label: t('admin.status.webhook'), ok: value.gitlab.webhookSecret, detail: value.gitlab.webhookSecret ? t('admin.status.set') : t('admin.status.webhookMissing') },
    { label: t('admin.status.sso'), ok: value.ssoProviders.length > 0, detail: value.ssoProviders.join(', ') || t('admin.status.ssoMissing') },
    { label: t('admin.status.migrations'), ok: migrationsOk, detail: t('admin.status.migrationsDetail', { applied: value.migrations.applied ?? '?', available: value.migrations.available ?? '?' }) }
  ]
})

const sending = ref(false)
async function onTestEmail() {
  sending.value = true
  try {
    const result = await sendTestEmail()
    toast.add({ title: result.sent ? t('admin.status.testSent', { to: result.to }) : t('admin.status.testNotSent'), color: result.sent ? 'success' : 'warning' })
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
  sending.value = false
}
</script>

<template>
  <div>
    <UPageCard
      :title="t('admin.status.title')"
      :description="t('admin.status.description')"
      variant="naked"
      orientation="horizontal"
      class="mb-4"
    >
      <UButton
        :label="t('admin.status.testEmail')"
        icon="i-lucide-mail"
        color="neutral"
        :loading="sending"
        class="w-fit lg:ms-auto"
        @click="onTestEmail"
      />
    </UPageCard>

    <UPageCard variant="subtle" :ui="{ container: 'p-0 sm:p-0 gap-y-0', wrapper: 'items-stretch' }">
      <ul role="list" class="divide-y divide-default">
        <li
          v-for="row in rows"
          :key="row.label"
          class="flex items-center justify-between gap-3 py-3 px-4 sm:px-6"
        >
          <div class="text-sm min-w-0">
            <p class="text-highlighted font-medium">
              {{ row.label }}
            </p>
            <p class="text-muted break-all">
              {{ row.detail }}
            </p>
          </div>
          <UBadge
            :label="row.ok ? t('admin.status.ok') : t('admin.status.notSet')"
            :color="row.ok ? 'success' : 'warning'"
            variant="subtle"
          />
        </li>
      </ul>
    </UPageCard>
  </div>
</template>
