<script setup lang="ts">
import { registrationModes, type RegistrationMode } from '#shared/schemas/admin'

const { profile } = useProfile()
if (!profile.value?.isAdmin) {
  throw createError({ status: 404, message: 'Page not found' })
}

const { users, settings, updateUser, setRegistration } = useInstanceAdmin()
const toast = useToast()

const registrationLabels: Record<RegistrationMode, string> = {
  open: 'Open: anyone can create an account',
  invite: 'Invitation only',
  closed: 'Closed: no new accounts'
}
const registrationItems = registrationModes.map(value => ({ value, label: registrationLabels[value] }))

async function run(action: () => Promise<unknown>) {
  try {
    await action()
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}
</script>

<template>
  <UDashboardPanel id="admin" :ui="{ body: 'lg:py-12' }">
    <template #header>
      <UDashboardNavbar title="Administration">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>
      </UDashboardNavbar>
    </template>

    <template #body>
      <div class="flex flex-col gap-4 sm:gap-6 lg:gap-12 w-full lg:max-w-2xl mx-auto">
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
            @update:model-value="value => run(() => setRegistration(value as RegistrationMode))"
          />
        </UPageCard>

        <div>
          <UPageCard
            title="Users"
            description="Every account on this instance. A disabled account cannot sign in and its API tokens stop working."
            variant="naked"
            class="mb-4"
          />
          <UPageCard variant="subtle" :ui="{ container: 'p-0 sm:p-0 gap-y-0', wrapper: 'items-stretch' }">
            <ul role="list" class="divide-y divide-default">
              <li v-for="user in users" :key="user.id" class="flex items-center justify-between gap-3 py-3 px-4 sm:px-6">
                <div class="flex items-center gap-3 min-w-0">
                  <UAvatar :alt="user.name" size="md" />
                  <div class="text-sm min-w-0">
                    <p class="text-highlighted font-medium truncate">
                      {{ user.name }}
                      <UBadge
                        v-if="user.isAdmin"
                        label="Admin"
                        variant="subtle"
                        size="sm"
                      />
                      <UBadge
                        v-if="user.disabledAt"
                        label="Disabled"
                        color="error"
                        variant="subtle"
                        size="sm"
                      />
                    </p>
                    <p class="text-muted truncate">
                      {{ user.email }}
                    </p>
                  </div>
                </div>

                <div v-if="user.id !== profile?.id" class="flex items-center gap-2">
                  <UButton
                    :label="user.isAdmin ? 'Remove admin' : 'Make admin'"
                    color="neutral"
                    variant="ghost"
                    @click="run(() => updateUser(user.id, { isAdmin: !user.isAdmin }))"
                  />
                  <UButton
                    :label="user.disabledAt ? 'Enable' : 'Disable'"
                    :color="user.disabledAt ? 'neutral' : 'error'"
                    variant="ghost"
                    @click="run(() => updateUser(user.id, { disabled: !user.disabledAt }))"
                  />
                </div>
              </li>
            </ul>
          </UPageCard>
        </div>
      </div>
    </template>
  </UDashboardPanel>
</template>
