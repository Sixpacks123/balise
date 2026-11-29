<script setup lang="ts">
import type { NavigationMenuItem } from '@nuxt/ui'

const { t } = useI18n()
const { canEdit, canManage } = usePermissions()

const links = computed(() => [{
  label: t('settings.nav.general'),
  icon: 'i-lucide-settings',
  to: '/settings/general'
}, {
  label: t('settings.nav.profile'),
  icon: 'i-lucide-user',
  to: '/settings/profile'
}, {
  label: t('settings.nav.security'),
  icon: 'i-lucide-shield-check',
  to: '/settings/security'
}, {
  label: t('settings.nav.members'),
  icon: 'i-lucide-users',
  to: '/settings/members'
}, {
  label: t('settings.nav.labels'),
  icon: 'i-lucide-tag',
  to: '/settings/labels'
}, ...canEdit.value
  ? [{
      label: t('settings.nav.trash'),
      icon: 'i-lucide-trash-2',
      to: '/settings/trash'
    }]
  : [], {
  label: t('settings.nav.calendar'),
  icon: 'i-lucide-calendar-sync',
  to: '/settings/calendar'
}, {
  label: t('settings.nav.agents'),
  icon: 'i-lucide-bot',
  to: '/settings/agents'
}, {
  label: t('settings.nav.tokens'),
  icon: 'i-lucide-key-round',
  to: '/settings/tokens'
}, ...(canManage.value
  ? [{
      label: t('settings.nav.webhooks'),
      icon: 'i-lucide-webhook',
      to: '/settings/webhooks'
    }]
  : [])] satisfies NavigationMenuItem[])
</script>

<template>
  <UDashboardPanel id="settings" :ui="{ body: 'lg:py-12' }">
    <template #header>
      <UDashboardNavbar :title="t('nav.settings')">
        <template #leading>
          <UDashboardSidebarCollapse />
          <PageIcon icon="i-lucide-settings" color="neutral" />
        </template>
        <template #right>
          <NotificationsButton />
        </template>
      </UDashboardNavbar>

      <UDashboardToolbar>
        <!-- NOTE: The `-mx-1` class is used to align with the `DashboardSidebarCollapse` button here. -->
        <UNavigationMenu :items="links" highlight class="-mx-1 flex-1" />
      </UDashboardToolbar>
    </template>

    <template #body>
      <div class="flex flex-col gap-4 sm:gap-6 lg:gap-12 w-full lg:max-w-2xl mx-auto">
        <NuxtPage />
      </div>
    </template>
  </UDashboardPanel>
</template>
