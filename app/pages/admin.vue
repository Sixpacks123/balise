<script setup lang="ts">
import type { NavigationMenuItem } from '@nuxt/ui'

const { t } = useI18n()
const { profile } = useProfile()
if (!profile.value?.isAdmin) {
  throw createError({ status: 404, message: 'Page not found' })
}

const links = computed(() => [{
  label: t('admin.nav.users'),
  icon: 'i-lucide-users',
  to: '/admin/users'
}, {
  label: t('admin.nav.workspaces'),
  icon: 'i-lucide-building-2',
  to: '/admin/workspaces'
}, {
  label: t('admin.nav.audit'),
  icon: 'i-lucide-scroll-text',
  to: '/admin/audit'
}, {
  label: t('admin.nav.status'),
  icon: 'i-lucide-activity',
  to: '/admin/status'
}, {
  label: t('nav.settings'),
  icon: 'i-lucide-sliders-horizontal',
  to: '/admin/settings'
}] satisfies NavigationMenuItem[])

// Tables use the full width, forms stay narrow.
const route = useRoute()
const narrow = computed(() => route.path === '/admin/settings' || 'id' in route.params)
</script>

<template>
  <UDashboardPanel id="admin">
    <template #header>
      <UDashboardNavbar :title="t('nav.admin')">
        <template #leading>
          <UDashboardSidebarCollapse />
          <PageIcon icon="i-lucide-shield" color="neutral" />
        </template>
      </UDashboardNavbar>

      <UDashboardToolbar>
        <UNavigationMenu :items="links" highlight class="-mx-1 flex-1" />
      </UDashboardToolbar>
    </template>

    <template #body>
      <div class="flex w-full flex-col gap-4 sm:gap-6" :class="narrow && 'mx-auto lg:max-w-3xl lg:py-6'">
        <NuxtPage />
      </div>
    </template>
  </UDashboardPanel>
</template>
