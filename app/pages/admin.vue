<script setup lang="ts">
import type { NavigationMenuItem } from '@nuxt/ui'

const { profile } = useProfile()
if (!profile.value?.isAdmin) {
  throw createError({ status: 404, message: 'Page not found' })
}

const links = [{
  label: 'Users',
  icon: 'i-lucide-users',
  to: '/admin/users'
}, {
  label: 'Workspaces',
  icon: 'i-lucide-building-2',
  to: '/admin/workspaces'
}, {
  label: 'Audit log',
  icon: 'i-lucide-scroll-text',
  to: '/admin/audit'
}, {
  label: 'Status',
  icon: 'i-lucide-activity',
  to: '/admin/status'
}, {
  label: 'Settings',
  icon: 'i-lucide-sliders-horizontal',
  to: '/admin/settings'
}] satisfies NavigationMenuItem[]
</script>

<template>
  <UDashboardPanel id="admin" :ui="{ body: 'lg:py-12' }">
    <template #header>
      <UDashboardNavbar title="Administration">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>
      </UDashboardNavbar>

      <UDashboardToolbar>
        <UNavigationMenu :items="links" highlight class="-mx-1 flex-1" />
      </UDashboardToolbar>
    </template>

    <template #body>
      <div class="flex flex-col gap-4 sm:gap-6 lg:gap-12 w-full lg:max-w-3xl mx-auto">
        <NuxtPage />
      </div>
    </template>
  </UDashboardPanel>
</template>
