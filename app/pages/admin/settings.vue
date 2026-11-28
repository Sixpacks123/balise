<script setup lang="ts">
import { registrationModes, twoFactorPolicies, type RegistrationMode, type TwoFactorPolicy } from '#shared/schemas/admin'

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

async function onChange(input: { registration?: RegistrationMode, twoFactor?: TwoFactorPolicy }) {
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
  </div>
</template>
