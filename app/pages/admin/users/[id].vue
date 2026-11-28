<script setup lang="ts">
const route = useRoute()
const userId = String(route.params.id)
const { profile } = useProfile()
const { user, error, update, createResetLink, revokeSessions, revokeToken, resetTwoFactor, removeIdentity, unlock, remove } = useAdminUser(userId)
const toast = useToast()
const { t, locale } = useI18n()

const isSelf = computed(() => profile.value?.id === userId)
const resetLink = ref('')
const deleteOpen = ref(false)

async function run(action: () => Promise<unknown>, success?: string) {
  try {
    await action()
    if (success) {
      toast.add({ title: success, color: 'success' })
    }
  } catch (cause) {
    toast.add({ title: errorMessage(cause), color: 'error' })
  }
}

function onResetLink() {
  return run(async () => {
    resetLink.value = await createResetLink()
  })
}

function onDelete() {
  return run(async () => {
    await remove()
    deleteOpen.value = false
    await navigateTo('/admin/users')
  }, t('admin.user.deleted'))
}

function formatDate(value: string | null) {
  return value ? new Date(value).toLocaleString(locale.value) : t('admin.user.never')
}
</script>

<template>
  <UAlert
    v-if="error"
    color="error"
    variant="subtle"
    :title="t('admin.user.notFound')"
  />
  <div v-else-if="user" class="space-y-6">
    <UPageCard variant="naked" orientation="horizontal">
      <template #title>
        <span class="flex items-center gap-2">
          {{ user.name }}
          <UBadge
            v-if="user.isAdmin"
            :label="t('admin.users.admin')"
            icon="i-lucide-shield-check"
            variant="subtle"
            size="sm"
          />
          <UBadge
            v-if="user.disabledAt"
            :label="t('admin.users.disabled')"
            icon="i-lucide-ban"
            color="error"
            variant="subtle"
            size="sm"
          />
          <UBadge
            v-if="user.totpEnabledAt"
            label="2FA"
            icon="i-lucide-key-round"
            color="success"
            variant="subtle"
            size="sm"
          />
          <UBadge
            v-if="user.locked"
            :label="t('admin.user.locked')"
            icon="i-lucide-lock"
            color="warning"
            variant="subtle"
            size="sm"
          />
        </span>
      </template>
      <template #description>
        {{ user.email }} · {{ t('admin.user.summary', { created: new Date(user.createdAt).toLocaleDateString(locale), login: formatDate(user.lastLoginAt) }) }}
      </template>
      <UButton
        :label="t('admin.user.all')"
        icon="i-lucide-arrow-left"
        color="neutral"
        variant="ghost"
        to="/admin/users"
        class="w-fit lg:ms-auto"
      />
    </UPageCard>

    <UPageCard
      v-if="!isSelf"
      :title="t('admin.user.account')"
      :description="t('admin.user.accountDescription')"
      variant="subtle"
    >
      <div class="flex flex-wrap gap-2">
        <UButton
          :label="user.disabledAt ? t('admin.user.enable') : t('admin.user.disable')"
          :icon="user.disabledAt ? 'i-lucide-user-check' : 'i-lucide-user-x'"
          :color="user.disabledAt ? 'neutral' : 'error'"
          variant="outline"
          @click="run(() => update({ disabled: !user!.disabledAt }))"
        />
        <UButton
          :label="user.isAdmin ? t('admin.user.removeAdmin') : t('admin.user.makeAdmin')"
          :icon="user.isAdmin ? 'i-lucide-shield-minus' : 'i-lucide-shield-plus'"
          color="neutral"
          variant="outline"
          @click="run(() => update({ isAdmin: !user!.isAdmin }))"
        />
        <UButton
          v-if="user.locked"
          :label="t('admin.user.unlock')"
          icon="i-lucide-lock-open"
          color="neutral"
          variant="outline"
          @click="run(unlock, t('admin.user.unlocked'))"
        />
        <UButton
          v-if="user.totpEnabledAt"
          :label="t('admin.user.resetTwoFactor')"
          icon="i-lucide-shield-off"
          color="neutral"
          variant="outline"
          @click="run(resetTwoFactor, t('admin.user.twoFactorReset'))"
        />
        <UButton
          v-if="!user.disabledAt"
          :label="t('admin.user.resetLink')"
          icon="i-lucide-link"
          color="neutral"
          variant="outline"
          @click="onResetLink"
        />
        <UButton
          :label="t('admin.user.delete')"
          icon="i-lucide-trash"
          color="error"
          variant="ghost"
          @click="deleteOpen = true"
        />
      </div>
      <UAlert
        v-if="resetLink"
        color="neutral"
        variant="subtle"
        :title="t('admin.user.shareResetLink')"
      >
        <template #description>
          <p class="font-mono text-xs break-all select-all">
            {{ resetLink }}
          </p>
        </template>
      </UAlert>
    </UPageCard>

    <UPageCard :title="t('admin.nav.workspaces')" variant="subtle">
      <p v-if="!user.workspaces.length" class="text-sm text-muted">
        {{ t('admin.user.noWorkspace') }}
      </p>
      <ul v-else role="list" class="text-sm space-y-1">
        <li v-for="workspace in user.workspaces" :key="workspace.id" class="flex justify-between">
          <span class="text-highlighted">{{ workspace.name }}</span>
          <span class="text-muted capitalize">{{ t(`roles.${workspace.role}`) }}</span>
        </li>
      </ul>
    </UPageCard>

    <UPageCard :title="t('settings.security.sessions')" variant="subtle">
      <template v-if="user.sessions.length && !isSelf" #description>
        <UButton
          :label="t('admin.user.signOutEverywhere')"
          icon="i-lucide-log-out"
          color="neutral"
          variant="outline"
          size="sm"
          @click="run(revokeSessions, t('admin.user.sessionsEnded'))"
        />
      </template>
      <p v-if="!user.sessions.length" class="text-sm text-muted">
        {{ t('admin.user.noSession') }}
      </p>
      <ul v-else role="list" class="text-sm space-y-1">
        <li v-for="session in user.sessions" :key="session.id" class="flex justify-between gap-3">
          <span class="text-highlighted">{{ describeDevice(session.userAgent) }}</span>
          <span class="text-muted">{{ session.ip ?? t('settings.security.unknownIp') }} · {{ formatDate(session.lastSeenAt) }}</span>
        </li>
      </ul>
    </UPageCard>

    <UPageCard :title="t('admin.user.sso')" :description="t('admin.user.ssoDescription')" variant="subtle">
      <p v-if="!user.identities.length" class="text-sm text-muted">
        {{ t('admin.user.noIdentity') }}
      </p>
      <ul v-else role="list" class="divide-y divide-default text-sm">
        <li v-for="identity in user.identities" :key="identity.id" class="flex items-center justify-between gap-3 py-2">
          <div class="min-w-0">
            <p class="text-highlighted truncate">
              {{ identity.provider === 'gitlab' ? 'GitLab' : 'OIDC' }} · {{ identity.email ?? t('admin.user.noEmail') }}
            </p>
            <p class="text-muted">
              {{ t('admin.user.lastUsed', { date: formatDate(identity.lastUsedAt) }) }}
            </p>
          </div>
          <UButton
            :label="t('gitlab.unlink')"
            icon="i-lucide-unlink"
            color="error"
            variant="ghost"
            @click="run(() => removeIdentity(identity.id), t('admin.user.unlinked'))"
          />
        </li>
      </ul>
    </UPageCard>

    <UPageCard :title="t('settings.nav.tokens')" variant="subtle">
      <p v-if="!user.tokens.length" class="text-sm text-muted">
        {{ t('admin.user.noToken') }}
      </p>
      <ul v-else role="list" class="divide-y divide-default text-sm">
        <li v-for="token in user.tokens" :key="token.id" class="flex items-center justify-between gap-3 py-2">
          <div class="min-w-0">
            <p class="text-highlighted truncate">
              {{ token.name }} · {{ token.workspaceName }}
            </p>
            <p class="text-muted">
              {{ token.scopes.join(', ') }} · {{ t('settings.tokens.lastUsed', { date: formatDate(token.lastUsedAt) }) }} · {{ token.expiresAt ? t('settings.tokens.expires', { date: new Date(token.expiresAt).toLocaleDateString(locale) }) : t('settings.tokens.noExpiry') }}
            </p>
          </div>
          <UButton
            :label="t('settings.tokens.revoke')"
            icon="i-lucide-ban"
            color="error"
            variant="ghost"
            @click="run(() => revokeToken(token.id))"
          />
        </li>
      </ul>
    </UPageCard>

    <UModal v-model:open="deleteOpen" :title="t('admin.user.delete')" :description="t('admin.user.deleteDescription', { email: user.email })">
      <template #body>
        <UButton
          :label="t('settings.general.deleteForever')"
          icon="i-lucide-trash"
          color="error"
          @click="onDelete"
        />
      </template>
    </UModal>
  </div>
</template>
