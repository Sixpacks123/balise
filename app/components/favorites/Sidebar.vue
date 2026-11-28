<script setup lang="ts">
import type { NavigationMenuItem } from '@nuxt/ui'

defineProps<{ collapsed?: boolean }>()
const emit = defineEmits<{ navigate: [] }>()

const { t } = useI18n()
const toast = useToast()
const { favorites, recents, reorder } = useFavorites()

const icons: Record<string, string> = { project: 'i-lucide-folder', task: 'i-lucide-square-check', saved_filter: 'i-lucide-bookmark' }

const recentItems = computed<NavigationMenuItem[]>(() => [{
  label: t('favorites.recents'),
  icon: 'i-lucide-history',
  children: recents.value.map(item => ({
    label: item.title,
    icon: icons[item.kind],
    to: shortcutPath(item),
    onSelect: () => emit('navigate')
  }))
}])

const dragged = ref<string>()

async function drop(targetId: string) {
  const from = dragged.value
  dragged.value = undefined
  if (!from || from === targetId) return
  const ids = favorites.value.map(item => item.id).filter(id => id !== from)
  ids.splice(ids.indexOf(targetId), 0, from)
  try {
    await reorder(ids)
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}
</script>

<template>
  <div v-if="favorites.length && !collapsed" class="space-y-0.5">
    <p class="px-2.5 py-1.5 text-xs font-semibold text-muted">
      {{ t('favorites.title') }}
    </p>
    <ul>
      <li
        v-for="item in favorites"
        :key="item.id"
        draggable="true"
        :class="dragged === item.id && 'opacity-50'"
        @dragstart="dragged = item.id"
        @dragend="dragged = undefined"
        @dragover.prevent
        @drop.prevent="drop(item.id)"
      >
        <UButton
          :to="shortcutPath(item)"
          :icon="icons[item.kind]"
          :label="item.title"
          color="neutral"
          variant="ghost"
          block
          class="justify-start font-normal"
          :ui="{ leadingIcon: 'text-warning', label: 'truncate' }"
          @click="emit('navigate')"
        />
      </li>
    </ul>
  </div>
  <UNavigationMenu
    v-if="recents.length && !collapsed"
    :items="recentItems"
    orientation="vertical"
  />
</template>
