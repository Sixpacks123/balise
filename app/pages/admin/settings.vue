<script setup lang="ts">
import { passwordLoginPolicies, registrationModes, twoFactorPolicies, type InstanceSettingsInput, type PasswordLoginPolicy, type RegistrationMode, type TwoFactorPolicy } from '#shared/schemas/admin'

const { settings, update } = useAdminSettings()
const toast = useToast()
const { t } = useI18n()

const registrationItems = computed(() => registrationModes.map(value => ({ value, label: t(`admin.settings.registration.${value}`) })))
const twoFactorItems = computed(() => twoFactorPolicies.map(value => ({ value, label: t(`admin.settings.twoFactor.${value}`) })))
const passwordLoginItems = computed(() => passwordLoginPolicies.map(value => ({ value, label: t(`admin.settings.passwordLogin.${value}`) })))
const ssoLabels = computed(() => settings.value?.ssoProviders.map(provider => provider.label).join(', '))

async function onChange(input: InstanceSettingsInput) {
  try {
    await update(input)
    return true
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
    return false
  }
}

const announcement = ref('')
watch(() => settings.value?.announcement, (value) => {
  announcement.value = value ?? ''
}, { immediate: true })

async function saveAnnouncement() {
  if (await onChange({ announcement: announcement.value })) {
    toast.add({ title: t('admin.settings.announcement.saved'), color: 'success' })
  }
}
</script>

<template>
  <div class="space-y-6">
    <UPageCard
      :title="t('admin.settings.registration.title')"
      :description="t('admin.settings.registration.description')"
      variant="subtle"
      orientation="horizontal"
    >
      <USelect
        :model-value="settings?.registration"
        :items="registrationItems"
        class="w-72 lg:ms-auto"
        @update:model-value="value => onChange({ registration: value as RegistrationMode })"
      />
    </UPageCard>

    <UPageCard
      :title="t('auth.twoFactor.title')"
      :description="t('admin.settings.twoFactor.description')"
      variant="subtle"
      orientation="horizontal"
    >
      <USelect
        :model-value="settings?.twoFactor"
        :items="twoFactorItems"
        class="w-72 lg:ms-auto"
        @update:model-value="value => onChange({ twoFactor: value as TwoFactorPolicy })"
      />
    </UPageCard>

    <UPageCard
      :title="t('admin.settings.passwordLogin.title')"
      :description="ssoLabels ? t('admin.settings.passwordLogin.sso', { providers: ssoLabels }) : t('admin.settings.passwordLogin.noSso')"
      variant="subtle"
      orientation="horizontal"
    >
      <USelect
        :model-value="settings?.passwordLogin"
        :items="passwordLoginItems"
        :disabled="!ssoLabels"
        class="w-72 lg:ms-auto"
        @update:model-value="value => onChange({ passwordLogin: value as PasswordLoginPolicy })"
      />
    </UPageCard>

    <UPageCard
      :title="t('admin.settings.domains.title')"
      :description="t('admin.settings.domains.description')"
      variant="subtle"
      orientation="horizontal"
    >
      <UInputTags
        :model-value="settings?.allowedEmailDomains ?? []"
        :placeholder="t('admin.settings.domains.placeholder')"
        class="w-72 lg:ms-auto"
        @update:model-value="value => onChange({ allowedEmailDomains: value })"
      />
    </UPageCard>

    <UPageCard
      :title="t('admin.settings.announcement.title')"
      :description="t('admin.settings.announcement.description')"
      variant="subtle"
    >
      <UTextarea
        v-model="announcement"
        :rows="2"
        :maxlength="500"
        class="w-full"
      />
      <UButton
        :label="t('admin.settings.announcement.save')"
        color="neutral"
        class="w-fit"
        @click="saveAnnouncement"
      />
    </UPageCard>
  </div>
</template>
