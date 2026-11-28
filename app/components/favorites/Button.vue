<script setup lang="ts">
import type { FavoriteKind } from '#shared/schemas/favorites'

const props = defineProps<{ kind: FavoriteKind, itemId: string, size?: 'xs' | 'sm' | 'md' }>()

const { t } = useI18n()
const toast = useToast()
const { find, toggle } = useFavorites()
const starred = computed(() => !!find(props.kind, props.itemId))

async function onClick() {
  try {
    await toggle({ kind: props.kind, itemId: props.itemId })
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}
</script>

<template>
  <UTooltip :text="starred ? t('favorites.remove') : t('favorites.add')">
    <UButton
      icon="i-lucide-star"
      :color="starred ? 'warning' : 'neutral'"
      :variant="starred ? 'soft' : 'ghost'"
      :size="size"
      :aria-label="starred ? t('favorites.remove') : t('favorites.add')"
      :aria-pressed="starred"
      @click.stop.prevent="onClick"
    />
  </UTooltip>
</template>
