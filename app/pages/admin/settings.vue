<script setup lang="ts">
import { passwordLoginPolicies, registrationModes, twoFactorPolicies, type InstanceSettingsInput, type PasswordLoginPolicy, type RegistrationMode, type TwoFactorPolicy } from '#shared/schemas/admin'

const { settings, update } = useAdminSettings()
const toast = useToast()

const registrationLabels: Record<RegistrationMode, string> = {
  open: 'Open: anyone can create an account',
  invite: 'Invitation only',
  closed: 'Closed: no new accounts'
}
const registrationItems = registrationModes.map(value => ({ value, label: registrationLabels[value] }))

const twoFactorLabels: Record<TwoFactorPolicy, string> = {
  optional: 'Optional',
  admins: 'Required for administrators',
  all: 'Required for everyone'
}
const twoFactorItems = twoFactorPolicies.map(value => ({ value, label: twoFactorLabels[value] }))

const passwordLoginLabels: Record<PasswordLoginPolicy, string> = {
  all: 'Password or single sign-on',
  admins: 'Single sign-on only (password for administrators)'
}
const passwordLoginItems = passwordLoginPolicies.map(value => ({ value, label: passwordLoginLabels[value] }))
const ssoLabels = computed(() => settings.value?.ssoProviders.map(provider => provider.label).join(', '))

async function onChange(input: InstanceSettingsInput) {
  try {
    await update(input)
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}
</script>

<template>
  <div class="space-y-6">
    <UPageCard
      title="Registration"
      description="Who can create an account on this instance."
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
      title="Two-factor authentication"
      description="Accounts it applies to must set it up before using Balise."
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
      title="Sign-in methods"
      :description="ssoLabels ? `Single sign-on with ${ssoLabels}. Administrators keep their password as a fallback.` : 'Set the GitLab or OIDC environment variables to enable single sign-on.'"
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
  </div>
</template>
