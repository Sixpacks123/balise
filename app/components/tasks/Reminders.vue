<script setup lang="ts">
const props = defineProps<{ taskId: string }>()

const toast = useToast()
const { t, locale } = useI18n()
const { reminders, add, remove } = useTaskReminders(() => props.taskId)
const remindAt = ref('')

async function onRemind() {
  try {
    await add(new Date(remindAt.value))
    remindAt.value = ''
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}
</script>

<template>
  <UFormField :label="t('tasks.reminders.title')" :description="t('tasks.reminders.description')">
    <ul v-if="reminders.length" role="list" class="space-y-1 text-sm mb-2">
      <li v-for="reminder in reminders" :key="reminder.id" class="flex items-center gap-2">
        <UIcon name="i-lucide-alarm-clock" class="size-4 text-muted" />
        <span :class="{ 'text-muted line-through': reminder.sentAt }">{{ new Date(reminder.remindAt).toLocaleString(locale) }}</span>
        <UButton
          icon="i-lucide-x"
          size="xs"
          color="neutral"
          variant="ghost"
          :aria-label="t('tasks.reminders.delete')"
          @click="remove(reminder.id)"
        />
      </li>
    </ul>
    <form class="flex items-center gap-2" @submit.prevent="onRemind">
      <UInput
        v-model="remindAt"
        type="datetime-local"
        size="sm"
        class="flex-1"
      />
      <UButton
        type="submit"
        :label="t('tasks.reminders.add')"
        size="sm"
        color="neutral"
        variant="outline"
        :disabled="!remindAt"
      />
    </form>
  </UFormField>
</template>
