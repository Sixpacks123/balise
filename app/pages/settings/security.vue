<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { changePasswordSchema, type ChangePasswordInput } from '#shared/schemas/auth'

const { sessions, changePassword, revokeSession, revokeOtherSessions } = useSecurity()
const toast = useToast()
const { t, locale } = useI18n()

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
  }, t('settings.security.passwordChanged'))
}
</script>

<template>
  <div class="space-y-6">
    <SettingsTwoFactorCard />

    <UPageCard :title="t('common.password')" :description="t('settings.security.passwordDescription')" variant="subtle">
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
            :placeholder="t('settings.security.current')"
            autocomplete="current-password"
            class="w-full"
          />
        </UFormField>
        <UFormField name="newPassword">
          <UInput
            v-model="password.newPassword"
            type="password"
            :placeholder="t('auth.reset.password')"
            autocomplete="new-password"
            class="w-full"
          />
        </UFormField>
        <UButton
          type="submit"
          :label="t('settings.security.change')"
          color="neutral"
          class="w-fit"
        />
      </UForm>
    </UPageCard>

    <div>
      <UPageCard
        :title="t('settings.security.sessions')"
        :description="t('settings.security.sessionsDescription')"
        variant="naked"
        orientation="horizontal"
        class="mb-4"
      >
        <UButton
          v-if="hasOthers"
          :label="t('settings.security.signOutOthers')"
          icon="i-lucide-log-out"
          color="neutral"
          variant="outline"
          class="w-fit lg:ms-auto"
          @click="run(revokeOtherSessions, t('settings.security.othersSignedOut'))"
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
                  :label="t('settings.security.thisDevice')"
                  icon="i-lucide-monitor-check"
                  variant="subtle"
                  size="sm"
                />
              </p>
              <p class="text-muted">
                {{ session.ip ?? t('settings.security.unknownIp') }} · {{ t('settings.security.lastActive', { date: new Date(session.lastSeenAt).toLocaleString(locale) }) }}
              </p>
            </div>
            <UButton
              v-if="!session.current"
              :label="t('settings.security.signOut')"
              icon="i-lucide-log-out"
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
