<script setup lang="ts">
import { registrationModes, type RegistrationMode } from '#shared/schemas/admin'

const { settings, setRegistration } = useAdminSettings()
const toast = useToast()

const registrationLabels: Record<RegistrationMode, string> = {
  open: 'Open: anyone can create an account',
  invite: 'Invitation only',
  closed: 'Closed: no new accounts'
}
const registrationItems = registrationModes.map(value => ({ value, label: registrationLabels[value] }))

async function onChange(value: RegistrationMode) {
  try {
    await setRegistration(value)
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}
</script>

<template>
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
      @update:model-value="value => onChange(value as RegistrationMode)"
    />
  </UPageCard>
</template>
