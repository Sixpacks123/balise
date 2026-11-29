<script setup lang="ts">
import type { NavigationMenuItem } from '@nuxt/ui'

const { isSearchOpen } = useDashboard()
const { t } = useI18n()

const { current, refresh: refreshWorkspaces, ready } = useWorkspaces()
await ready
const { profile } = useProfile()

const route = useRoute()
watchEffect(() => {
  if (profile.value?.twoFactorSetupRequired && route.path !== '/settings/security') {
    navigateTo('/settings/security')
  }
})

useActivityEvents((event) => {
  if (event.entityType === 'workspace') {
    refreshWorkspaces()
  }
})

const open = ref(false)

const { projects } = useProjects()
const { canEdit } = usePermissions()
const { announcement } = useInstance()
const { requests: pendingRequests } = useIntake()
const { mergeRequests } = useMyMergeRequests()
const toReview = computed(() => mergeRequests.value.filter(m => m.reviewing && !m.draft).length)

const close = () => {
  open.value = false
}

const links = computed(() => [{
  label: t('nav.home'),
  icon: 'i-lucide-house',
  to: '/',
  onSelect: close
}, {
  label: t('nav.myTasks'),
  icon: 'i-lucide-list-checks',
  to: '/tasks',
  badge: canEdit.value && pendingRequests.value.length ? String(pendingRequests.value.length) : undefined,
  onSelect: close
}, {
  label: t('nav.mergeRequests'),
  icon: 'i-lucide-git-pull-request',
  to: '/merge-requests',
  badge: toReview.value ? String(toReview.value) : undefined,
  onSelect: close
}, {
  label: t('nav.agents'),
  icon: 'i-lucide-bot',
  to: '/agents',
  onSelect: close
}, {
  label: t('nav.projects'),
  icon: 'i-lucide-folder-kanban',
  to: '/projects',
  defaultOpen: true,
  children: projects.value.filter(p => !p.archivedAt).map(project => ({
    label: project.name,
    to: `/projects/${project.key}`,
    onSelect: close
  }))
}, {
  label: t('nav.settings'),
  icon: 'i-lucide-settings',
  to: '/settings/general',
  onSelect: close
}, ...(profile.value?.isAdmin
  ? [{
      label: t('nav.admin'),
      icon: 'i-lucide-shield',
      to: '/admin',
      onSelect: close
    }]
  : [])] satisfies NavigationMenuItem[])

const linkColors: Record<string, string> = {
  '/': 'text-primary',
  '/todos': 'text-accent',
  '/triage': 'text-success',
  '/tasks': 'text-info',
  '/merge-requests': 'text-pop',
  '/projects': 'text-warning'
}

function colorLink(link: NavigationMenuItem): NavigationMenuItem {
  const color = linkColors[String(link.to)]
  return color ? { ...link, ui: { linkLeadingIcon: color } } : link
}

const { term, results, loading } = useSearch()
const { recents } = useFavorites()

const groups = computed(() => [...!term.value && recents.value.length
  ? [{
      id: 'recents',
      label: t('favorites.recents'),
      items: recents.value.map(item => ({
        label: item.title,
        suffix: item.ref ?? item.projectKey,
        icon: item.kind === 'task' ? 'i-lucide-square-check' : 'i-lucide-folder',
        to: shortcutPath(item)
      }))
    }]
  : [], {
  id: 'links',
  label: t('nav.goTo'),
  items: links.value
}, ...results.value
  ? [{
      id: 'tasks',
      label: t('search.tasks'),
      ignoreFilter: true,
      items: results.value.tasks.map(task => ({
        label: task.title,
        suffix: task.ref,
        icon: statusMeta[task.status].icon,
        ui: { itemLeadingIcon: statusMeta[task.status].iconClass },
        to: taskPath(task.ref)
      }))
    }, {
      id: 'comments',
      label: t('search.comments'),
      ignoreFilter: true,
      items: results.value.comments.map(comment => ({ label: comment.excerpt ?? undefined, description: comment.title, suffix: comment.taskRef, icon: 'i-lucide-message-square', to: taskPath(comment.taskRef) }))
    }, {
      id: 'projects',
      label: t('search.projects'),
      ignoreFilter: true,
      items: results.value.projects.map(project => ({ label: project.name, suffix: project.key, icon: 'i-lucide-folder', to: `/projects/${project.key}` }))
    }, {
      id: 'milestones',
      label: t('search.milestones'),
      ignoreFilter: true,
      items: results.value.milestones.map(milestone => ({ label: milestone.name, suffix: milestone.projectKey, icon: 'i-lucide-milestone', to: `/projects/${milestone.projectKey}/roadmap` }))
    }, {
      id: 'decisions',
      label: t('search.decisions'),
      ignoreFilter: true,
      items: results.value.decisions.map(decision => ({ label: decision.title, description: decision.excerpt ?? undefined, suffix: decision.projectKey, icon: 'i-lucide-gavel', to: `/projects/${decision.projectKey}/registers?tab=decisions` }))
    }, {
      id: 'notes',
      label: t('search.notes'),
      ignoreFilter: true,
      items: results.value.notes.map(note => ({ label: note.excerpt ?? undefined, suffix: note.projectKey, icon: 'i-lucide-brain', to: `/projects/${note.projectKey}/memory` }))
    }, {
      id: 'members',
      label: t('search.members'),
      ignoreFilter: true,
      items: results.value.members.map(member => ({ label: member.name, suffix: member.email, icon: 'i-lucide-user', to: '/settings/members' }))
    }]
  : []])
</script>

<template>
  <UDashboardGroup unit="rem">
    <UDashboardSidebar
      id="default"
      v-model:open="open"
      collapsible
      resizable
      class="bg-primary/5"
    >
      <template #header="{ collapsed }">
        <NuxtLink to="/" class="flex items-center px-2.5" :class="collapsed && 'mx-auto px-0'">
          <AppLogo :symbol="collapsed" class="h-7" />
        </NuxtLink>
      </template>

      <template #default="{ collapsed }">
        <TeamsMenu :collapsed="collapsed" />

        <UAlert
          v-if="announcement && !collapsed"
          :description="announcement"
          icon="i-lucide-megaphone"
          color="warning"
          variant="subtle"
        />

        <UDashboardSearchButton :collapsed="collapsed" class="bg-transparent ring-default" />

        <UNavigationMenu
          :collapsed="collapsed"
          :items="links.map(colorLink)"
          orientation="vertical"
          tooltip
        />

        <FavoritesSidebar :collapsed="collapsed" @navigate="close" />
      </template>

      <template #footer="{ collapsed }">
        <UserMenu :collapsed="collapsed" />
      </template>
    </UDashboardSidebar>

    <UDashboardSearch
      v-model:open="isSearchOpen"
      v-model:search-term="term"
      :groups="groups"
      :loading="loading"
      :placeholder="$t('search.placeholder')"
    />

    <slot />

    <NotificationsSlideover v-if="current" />
    <ShortcutsHelpModal />
  </UDashboardGroup>
</template>
