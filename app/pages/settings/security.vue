<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { changePasswordSchema, type ChangePasswordInput } from '#shared/schemas/auth'

const { sessions, changePassword, revokeSession, revokeOtherSessions } = useSecurity()
const toast = useToast()

const password = reactive<ChangePasswordInput>({ currentPassword: '', newPassword: '' })
const hasOthers = computed(() => sessions.value.some(session => !session.current))

async function run(action: () => Promise<unknown>, success?: string) {
  try {
    await action()
    if (success) {
      toast.add({ title: success, color: 'success' })
    }
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}

function onPassword(event: FormSubmitEvent<ChangePasswordInput>) {
  return run(async () => {
    await changePassword(event.data)
    Object.assign(password, { currentPassword: '', newPassword: '' })
  }, 'Password changed. Your other sessions were signed out.')
}
</script>

<template>
  <div class="space-y-6">
    <SettingsTwoFactorCard />

    <UPageCard title="Password" description="Changing it signs out your other sessions." variant="subtle">
      <UForm
        :schema="changePasswordSchema"
        :state="password"
        class="flex flex-col gap-4 max-w-xs"
        @submit="onPassword"
      >
        <UFormField name="currentPassword">
          <UInput
            v-model="password.currentPassword"
            type="password"
            placeholder="Current password"
            autocomplete="current-password"
            class="w-full"
          />
        </UFormField>
        <UFormField name="newPassword">
          <UInput
            v-model="password.newPassword"
            type="password"
            placeholder="New password"
            autocomplete="new-password"
            class="w-full"
          />
        </UFormField>
        <UButton
          type="submit"
          label="Change password"
          color="neutral"
          class="w-fit"
        />
      </UForm>
    </UPageCard>

    <div>
      <UPageCard
        title="Sessions"
        description="Devices signed in to your account."
        variant="naked"
        orientation="horizontal"
        class="mb-4"
      >
        <UButton
          v-if="hasOthers"
          label="Sign out other sessions"
          color="neutral"
          variant="outline"
          class="w-fit lg:ms-auto"
          @click="run(revokeOtherSessions, 'Other sessions signed out')"
        />
      </UPageCard>
      <UPageCard variant="subtle" :ui="{ container: 'p-0 sm:p-0 gap-y-0', wrapper: 'items-stretch' }">
        <ul role="list" class="divide-y divide-default">
          <li v-for="session in sessions" :key="session.id" class="flex items-center justify-between gap-3 py-3 px-4 sm:px-6">
            <div class="text-sm min-w-0">
              <p class="text-highlighted font-medium truncate">
                {{ describeDevice(session.userAgent) }}
                <UBadge
                  v-if="session.current"
                  label="This device"
                  variant="subtle"
                  size="sm"
                />
              </p>
              <p class="text-muted">
                {{ session.ip ?? 'Unknown IP' }} · last active {{ new Date(session.lastSeenAt).toLocaleString() }}
              </p>
            </div>
            <UButton
              v-if="!session.current"
              label="Sign out"
              color="neutral"
              variant="ghost"
              @click="run(() => revokeSession(session.id))"
            />
          </li>
        </ul>
      </UPageCard>
    </div>
  </div>
</template>
