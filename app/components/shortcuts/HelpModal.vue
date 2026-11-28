<script setup lang="ts">
const { t } = useI18n()
const { isShortcutsHelpOpen } = useDashboard()
const groups = useShortcutGroups()

/** `g-h` reads as g then h. */
function keysOf(keys: string) {
  return keys.split('-')
}
</script>

<template>
  <UModal v-model:open="isShortcutsHelpOpen" :title="t('shortcuts.title')" :description="t('shortcuts.description')">
    <template #body>
      <div class="space-y-6">
        <section v-for="group in groups" :key="group.title" class="space-y-2">
          <h3 class="text-sm font-medium text-highlighted">
            {{ t(group.title) }}
          </h3>
          <dl class="divide-y divide-default">
            <div v-for="shortcut in group.shortcuts" :key="shortcut.keys" class="flex items-center justify-between gap-4 py-1.5 text-sm">
              <dt class="text-muted">
                {{ t(shortcut.label) }}
              </dt>
              <dd class="flex items-center gap-1">
                <template v-for="(key, index) in keysOf(shortcut.keys)" :key="index">
                  <span v-if="index" class="text-xs text-dimmed">{{ t('shortcuts.then') }}</span>
                  <UKbd :value="key" />
                </template>
              </dd>
            </div>
          </dl>
        </section>
      </div>
    </template>
  </UModal>
</template>
