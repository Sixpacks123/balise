<script setup lang="ts">
import { digestFrequencies, emailLocales, notificationChannels, tunableNotificationKinds, type NotificationSettingsInput } from '#shared/schemas/notifications'

const { t } = useI18n()
const { settings, save } = useNotificationSettings()
const { run, busy } = useToastAction()

const state = reactive<Required<NotificationSettingsInput>>({ digest: 'off', locale: 'en', channels: {} })
watch(settings, (value) => {
  if (value) {
    Object.assign(state, { digest: value.digest, locale: value.locale, channels: { ...value.channels } })
  }
}, { immediate: true })

const channelItems = computed(() => notificationChannels.map(value => ({ label: t(`notificationSettings.channels.${value}`), value })))
const digestItems = computed(() => digestFrequencies.map(value => ({ label: t(`notificationSettings.digest.${value}`), value })))
const localeItems = computed(() => emailLocales.map(value => ({ label: t(`notificationSettings.locales.${value}`), value })))
</script>

<template>
  <form class="space-y-6" @submit.prevent="run(() => save(state), t('notificationSettings.saved'))">
    <UPageCard
      :title="t('notificationSettings.title')"
      :description="t('notificationSettings.description')"
      variant="naked"
      orientation="horizontal"
    >
      <UButton
        type="submit"
        :label="t('common.save')"
        :loading="busy"
        class="w-fit lg:ms-auto"
      />
    </UPageCard>

    <UPageCard :title="t('notificationSettings.channels.title')" :description="t('notificationSettings.channels.description')" variant="subtle">
      <template v-for="(kind, index) in tunableNotificationKinds" :key="kind">
        <USeparator v-if="index" />
        <UFormField :label="t(`notificationSettings.kinds.${kind}`)" class="flex max-sm:flex-col justify-between items-start gap-4">
          <USelect
            :model-value="state.channels[kind] ?? 'app'"
            :items="channelItems"
            class="w-40"
            @update:model-value="channel => state.channels[kind] = channel"
          />
        </UFormField>
      </template>
    </UPageCard>

    <UPageCard :title="t('notificationSettings.email.title')" :description="t('notificationSettings.email.description')" variant="subtle">
      <UFormField
        :label="t('notificationSettings.digest.label')"
        :description="t('notificationSettings.digest.description')"
        class="flex max-sm:flex-col justify-between items-start gap-4"
      >
        <USelect v-model="state.digest" :items="digestItems" class="w-40" />
      </UFormField>
      <USeparator />
      <UFormField
        :label="t('notificationSettings.locale.label')"
        :description="t('notificationSettings.locale.description')"
        class="flex max-sm:flex-col justify-between items-start gap-4"
      >
        <USelect v-model="state.locale" :items="localeItems" class="w-40" />
      </UFormField>
    </UPageCard>
  </form>
</template>
