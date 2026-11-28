<script setup lang="ts">
import { inviteRoles, passwordLoginPolicies, registrationModes, twoFactorPolicies, type InstanceSettingsInput, type InviteRole, type PasswordLoginPolicy, type RegistrationMode, type TwoFactorPolicy } from '#shared/schemas/admin'

const { settings, update } = useAdminSettings()
const toast = useToast()
const { t } = useI18n()

const registrationItems = computed(() => registrationModes.map(value => ({ value, label: t(`admin.settings.registration.${value}`) })))
const twoFactorItems = computed(() => twoFactorPolicies.map(value => ({ value, label: t(`admin.settings.twoFactor.${value}`) })))
const passwordLoginItems = computed(() => passwordLoginPolicies.map(value => ({ value, label: t(`admin.settings.passwordLogin.${value}`) })))
const inviteRoleItems = computed(() => inviteRoles.map(value => ({ value, label: t(`roles.${value}`) })))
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

const name = ref('')
watch(() => settings.value?.name, (value) => {
  name.value = value ?? ''
}, { immediate: true })

async function saveName() {
  if (name.value.trim() && await onChange({ name: name.value })) {
    toast.add({ title: t('admin.settings.name.saved'), color: 'success' })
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
      :title="t('admin.settings.name.title')"
      :description="t('admin.settings.name.description')"
      variant="subtle"
      orientation="horizontal"
    >
      <form class="flex gap-2 w-72 lg:ms-auto" @submit.prevent="saveName">
        <UInput v-model="name" :maxlength="60" class="flex-1" />
        <UButton type="submit" :label="t('common.save')" color="neutral" />
      </form>
    </UPageCard>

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
      :title="t('admin.settings.inviteRole.title')"
      :description="t('admin.settings.inviteRole.description')"
      variant="subtle"
      orientation="horizontal"
    >
      <USelect
        :model-value="settings?.defaultInviteRole"
        :items="inviteRoleItems"
        class="w-72 lg:ms-auto"
        @update:model-value="value => onChange({ defaultInviteRole: value as InviteRole })"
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
