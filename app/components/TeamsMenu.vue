<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'

defineProps<{
  collapsed?: boolean
}>()

const { t } = useI18n()
const { workspaces, current, select } = useWorkspaces()
const createOpen = ref(false)

const items = computed<DropdownMenuItem[][]>(() => [
  workspaces.value.map(workspace => ({
    label: workspace.name,
    avatar: { alt: workspace.name, color: avatarColor(workspace.name) },
    type: 'checkbox' as const,
    checked: workspace.id === current.value?.id,
    onSelect() {
      select(workspace.id)
    }
  })),
  [{
    label: t('workspaces.new'),
    icon: 'i-lucide-circle-plus',
    onSelect() {
      createOpen.value = true
    }
  }]
])
</script>

<template>
  <UDropdownMenu
    :items="items"
    :content="{ align: 'center', collisionPadding: 12 }"
    :ui="{ content: collapsed ? 'w-40' : 'w-(--reka-dropdown-menu-trigger-width)' }"
  >
    <UButton
      :avatar="{ alt: current?.name ?? 'Balise', color: avatarColor(current?.name ?? 'Balise') }"
      :label="collapsed ? undefined : (current?.name ?? t('workspaces.none'))"
      :trailing-icon="collapsed ? undefined : 'i-lucide-chevrons-up-down'"
      color="neutral"
      variant="ghost"
      block
      :square="collapsed"
      class="data-[state=open]:bg-elevated"
      :class="[!collapsed && 'py-2']"
      :ui="{
        trailingIcon: 'text-dimmed'
      }"
    />
  </UDropdownMenu>

  <WorkspacesCreateModal v-model:open="createOpen" />
</template>
