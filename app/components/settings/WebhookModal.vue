<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { createWebhookSchema, webhookEvents, type CreateWebhookInput } from '#shared/schemas/webhooks'

const props = defineProps<{ webhook?: WebhookItem }>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ created: [secret: string] }>()

const { create, update } = useWebhooks()
const { projects } = useProjects()
const { run, busy } = useToastAction()
const { t } = useI18n()

const state = reactive<CreateWebhookInput>({ name: '', url: '', events: ['task.created'], projectIds: [] })
const eventItems = computed(() => webhookEvents.map(event => ({ label: t(`settings.webhooks.events.${event.replace('.', '_')}`), description: event, value: event })))
const projectItems = computed(() => projects.value.map(project => ({ label: `${project.key} · ${project.name}`, value: project.id })))

watch(open, (value) => {
  if (value) {
    Object.assign(state, props.webhook
      ? { name: props.webhook.name, url: props.webhook.url, events: [...props.webhook.events], projectIds: [...props.webhook.projectIds] }
      : { name: '', url: '', events: ['task.created'], projectIds: [] })
  }
}, { immediate: true })

function onSubmit(event: FormSubmitEvent<CreateWebhookInput>) {
  return run(async () => {
    if (props.webhook) {
      await update(props.webhook.id, event.data)
    } else {
      emit('created', await create(event.data))
    }
    open.value = false
  })
}
</script>

<template>
  <UModal v-model:open="open" :title="webhook ? t('settings.webhooks.edit') : t('settings.webhooks.create')" :description="t('settings.webhooks.formDescription')">
    <template #body>
      <UForm
        id="webhook-form"
        :schema="createWebhookSchema"
        :state="state"
        class="space-y-4"
        @submit="onSubmit"
      >
        <UFormField :label="t('common.name')" name="name">
          <UInput v-model="state.name" placeholder="n8n" class="w-full" />
        </UFormField>
        <UFormField label="URL" name="url">
          <UInput
            v-model="state.url"
            type="url"
            placeholder="https://n8n.example.com/webhook/balise"
            class="w-full"
          />
        </UFormField>
        <UFormField :label="t('settings.webhooks.eventsLabel')" name="events">
          <UCheckboxGroup v-model="state.events" :items="eventItems" />
        </UFormField>
        <UFormField :label="t('nav.projects')" name="projectIds" :description="t('settings.webhooks.projectsHint')">
          <USelectMenu
            v-model="state.projectIds"
            :items="projectItems"
            value-key="value"
            multiple
            :placeholder="t('settings.webhooks.allProjects')"
            class="w-full"
          />
        </UFormField>
      </UForm>
    </template>
    <template #footer>
      <UButton
        type="submit"
        form="webhook-form"
        :label="webhook ? t('common.save') : t('common.create')"
        :loading="busy"
      />
    </template>
  </UModal>
</template>
