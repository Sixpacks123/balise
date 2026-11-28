<script setup lang="ts">
import type { NavigationMenuItem } from '@nuxt/ui'

const links = [{
  label: 'General',
  icon: 'i-lucide-settings',
  to: '/settings/general'
}, {
  label: 'Profile',
  icon: 'i-lucide-user',
  to: '/settings/profile'
}, {
  label: 'Security',
  icon: 'i-lucide-shield-check',
  to: '/settings/security'
}, {
  label: 'Members',
  icon: 'i-lucide-users',
  to: '/settings/members'
}, {
  label: 'Labels',
  icon: 'i-lucide-tag',
  to: '/settings/labels'
}, {
  label: 'API tokens',
  icon: 'i-lucide-key-round',
  to: '/settings/tokens'
}] satisfies NavigationMenuItem[]
</script>

<template>
  <UDashboardPanel id="settings" :ui="{ body: 'lg:py-12' }">
    <template #header>
      <UDashboardNavbar title="Settings">
        <template #leading>
          <UDashboardSidebarCollapse />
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
