<script setup lang="ts">
const route = useRoute()
const userId = String(route.params.id)
const { profile } = useProfile()
const { user, error, update, createResetLink, revokeSessions, revokeToken, resetTwoFactor, removeIdentity, unlock, remove } = useAdminUser(userId)
const toast = useToast()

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
  }, 'Account deleted')
}

function formatDate(value: string | null) {
  return value ? new Date(value).toLocaleString() : 'never'
}
</script>

<template>
  <UAlert
    v-if="error"
    color="error"
    variant="subtle"
    title="User not found"
  />
  <div v-else-if="user" class="space-y-6">
    <UPageCard variant="naked" orientation="horizontal">
      <template #title>
        <span class="flex items-center gap-2">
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
          <UBadge
            v-if="user.totpEnabledAt"
            label="2FA"
            color="success"
            variant="subtle"
            size="sm"
          />
          <UBadge
            v-if="user.locked"
            label="Locked"
            color="warning"
            variant="subtle"
            size="sm"
          />
        </span>
      </template>
      <template #description>
        {{ user.email }} · created {{ new Date(user.createdAt).toLocaleDateString() }} · last login {{ formatDate(user.lastLoginAt) }}
      </template>
      <UButton
        label="All users"
        icon="i-lucide-arrow-left"
        color="neutral"
        variant="ghost"
        to="/admin/users"
        class="w-fit lg:ms-auto"
      />
    </UPageCard>

    <UPageCard
      v-if="!isSelf"
      title="Account"
      description="A disabled account cannot sign in, its sessions end and its API tokens stop working."
      variant="subtle"
    >
      <div class="flex flex-wrap gap-2">
        <UButton
          :label="user.disabledAt ? 'Enable account' : 'Disable account'"
          :color="user.disabledAt ? 'neutral' : 'error'"
          variant="outline"
          @click="run(() => update({ disabled: !user!.disabledAt }))"
        />
        <UButton
          :label="user.isAdmin ? 'Remove admin' : 'Make admin'"
          color="neutral"
          variant="outline"
          @click="run(() => update({ isAdmin: !user!.isAdmin }))"
        />
        <UButton
          v-if="user.locked"
          label="Unlock sign-in"
          color="neutral"
          variant="outline"
          @click="run(unlock, 'Sign-in unlocked')"
        />
        <UButton
          v-if="user.totpEnabledAt"
          label="Reset 2FA"
          color="neutral"
          variant="outline"
          @click="run(resetTwoFactor, 'Two-factor authentication reset')"
        />
        <UButton
          v-if="!user.disabledAt"
          label="Password reset link"
          color="neutral"
          variant="outline"
          @click="onResetLink"
        />
        <UButton
          label="Delete account"
          color="error"
          variant="ghost"
          @click="deleteOpen = true"
        />
      </div>
      <UAlert
        v-if="resetLink"
        color="neutral"
        variant="subtle"
        title="Share this link with the person. It expires in 7 days."
      >
        <template #description>
          <p class="font-mono text-xs break-all select-all">
            {{ resetLink }}
          </p>
        </template>
      </UAlert>
    </UPageCard>

    <UPageCard title="Workspaces" variant="subtle">
      <p v-if="!user.workspaces.length" class="text-sm text-muted">
        Not a member of any workspace.
      </p>
      <ul v-else role="list" class="text-sm space-y-1">
        <li v-for="workspace in user.workspaces" :key="workspace.id" class="flex justify-between">
          <span class="text-highlighted">{{ workspace.name }}</span>
          <span class="text-muted capitalize">{{ workspace.role }}</span>
        </li>
      </ul>
    </UPageCard>

    <UPageCard title="Sessions" variant="subtle">
      <template v-if="user.sessions.length && !isSelf" #description>
        <UButton
          label="Sign out everywhere"
          color="neutral"
          variant="outline"
          size="sm"
          @click="run(revokeSessions, 'Sessions ended')"
        />
      </template>
      <p v-if="!user.sessions.length" class="text-sm text-muted">
        No active session.
      </p>
      <ul v-else role="list" class="text-sm space-y-1">
        <li v-for="session in user.sessions" :key="session.id" class="flex justify-between gap-3">
          <span class="text-highlighted">{{ describeDevice(session.userAgent) }}</span>
          <span class="text-muted">{{ session.ip ?? 'Unknown IP' }} · {{ formatDate(session.lastSeenAt) }}</span>
        </li>
      </ul>
    </UPageCard>

    <UPageCard title="Single sign-on" description="Accounts from an identity provider that sign in to this user." variant="subtle">
      <p v-if="!user.identities.length" class="text-sm text-muted">
        No linked account.
      </p>
      <ul v-else role="list" class="divide-y divide-default text-sm">
        <li v-for="identity in user.identities" :key="identity.id" class="flex items-center justify-between gap-3 py-2">
          <div class="min-w-0">
            <p class="text-highlighted truncate">
              {{ identity.provider === 'gitlab' ? 'GitLab' : 'OIDC' }} · {{ identity.email ?? 'no email' }}
            </p>
            <p class="text-muted">
              Last used {{ formatDate(identity.lastUsedAt) }}
            </p>
          </div>
          <UButton
            label="Unlink"
            color="error"
            variant="ghost"
            @click="run(() => removeIdentity(identity.id), 'Account unlinked')"
          />
        </li>
      </ul>
    </UPageCard>

    <UPageCard title="API tokens" variant="subtle">
      <p v-if="!user.tokens.length" class="text-sm text-muted">
        No API token.
      </p>
      <ul v-else role="list" class="divide-y divide-default text-sm">
        <li v-for="token in user.tokens" :key="token.id" class="flex items-center justify-between gap-3 py-2">
          <div class="min-w-0">
            <p class="text-highlighted truncate">
              {{ token.name }} · {{ token.workspaceName }}
            </p>
            <p class="text-muted">
              {{ token.scopes.join(', ') }} · last used {{ formatDate(token.lastUsedAt) }} · {{ token.expiresAt ? `expires ${new Date(token.expiresAt).toLocaleDateString()}` : 'no expiry' }}
            </p>
          </div>
          <UButton
            label="Revoke"
            color="error"
            variant="ghost"
            @click="run(() => revokeToken(token.id))"
          />
        </li>
      </ul>
    </UPageCard>

    <UModal v-model:open="deleteOpen" title="Delete account" :description="`Delete ${user.email}? Their tasks and comments stay, shown as Former member.`">
      <template #body>
        <UButton label="Delete forever" color="error" @click="onDelete" />
      </template>
    </UModal>
  </div>
</template>
