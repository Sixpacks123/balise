<script setup lang="ts">
const props = defineProps<{ note: string, saving?: boolean }>()
const emit = defineEmits<{ save: [body: string] }>()

const { t } = useI18n()
const body = ref(props.note)
watch(() => props.note, (note) => {
  body.value = note
})
const changed = computed(() => body.value.trim() !== props.note.trim())
</script>

<template>
  <div class="space-y-2">
    <TasksEditor v-model="body" :placeholder="t('journal.note.placeholder')" />
    <UButton
      :label="t('common.save')"
      icon="i-lucide-check"
      :disabled="!changed"
      :loading="saving"
      @click="emit('save', body)"
    />
  </div>
</template>
