<script setup lang="ts">
/** The public links still working in the workspace: renewing gives a new URL, revoking stops the link at once. */
const { links, renew, revoke } = useShareLinks()
const { run } = useToastAction()
const { t, d } = useI18n()

const renewed = ref('')

function onRenew(link: ShareLinkItem) {
  return run(async () => {
    renewed.value = (await renew(link.id)).url
  })
}

function subject(link: ShareLinkItem) {
  return link.releaseName
    ? t('sharing.list.release', { project: link.projectKey, name: link.releaseName })
    : t('sharing.list.roadmap', { project: link.projectKey })
}

function details(link: ShareLinkItem) {
  return [
    link.expiresAt ? t('sharing.list.expires', { date: d(new Date(link.expiresAt), { day: 'numeric', month: 'short', year: 'numeric' }) }) : t('sharing.expiry.never'),
    link.hasPassword ? t('sharing.list.password') : null,
    link.createdByName ? t('sharing.list.by', { name: link.createdByName }) : null
  ].filter(Boolean).join(' · ')
}
</script>

<template>
  <UPageCard :title="t('sharing.list.title')" :description="t('sharing.list.description')" variant="subtle">
    <UAlert
      v-if="renewed"
      color="success"
      variant="subtle"
      :title="t('sharing.created')"
      :description="renewed"
      :close="true"
      :ui="{ description: 'font-mono break-all' }"
      @update:open="renewed = ''"
    />
    <p v-if="!links.length" class="text-sm text-muted">
      {{ t('sharing.list.empty') }}
    </p>
    <ul v-else role="list" class="divide-y divide-default">
      <li v-for="link in links" :key="link.id" class="flex items-center justify-between gap-3 py-3">
        <div class="text-sm min-w-0">
          <p class="text-highlighted font-medium truncate">
            {{ subject(link) }}
          </p>
          <p class="text-muted truncate">
            {{ details(link) }}
          </p>
        </div>
        <div class="flex gap-1">
          <UButton
            :label="t('sharing.list.renew')"
            color="neutral"
            variant="ghost"
            @click="onRenew(link)"
          />
          <UButton
            :label="t('sharing.list.revoke')"
            color="error"
            variant="ghost"
            @click="run(() => revoke(link.id), t('sharing.list.revoked'))"
          />
        </div>
      </li>
    </ul>
  </UPageCard>
</template>
