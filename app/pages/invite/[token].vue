<script setup lang="ts">
definePageMeta({ layout: false })

const route = useRoute()
const token = String(route.params.token)
const { t } = useI18n()
const { loggedIn, user } = useUserSession()
const { invitation, error, accept } = useInvitation(token)
const failure = ref('')

const sameAccount = computed(() => user.value?.email === invitation.value?.email)
const here = `/invite/${token}`

async function onAccept() {
  failure.value = ''
  try {
    await accept()
    await navigateTo('/')
  } catch (cause) {
    failure.value = errorMessage(cause)
  }
}
</script>

<template>
  <div class="flex min-h-screen items-center justify-center p-4">
    <UPageCard class="w-full max-w-sm">
      <UAlert
        v-if="error"
        color="error"
        variant="subtle"
        :title="t('auth.invite.invalid')"
        :description="t('auth.invite.invalidDescription')"
      />
      <template v-else-if="invitation">
        <div class="space-y-1">
          <h1 class="text-xl font-semibold text-highlighted">
            {{ t('auth.invite.title', { workspace: invitation.workspaceName }) }}
          </h1>
          <p class="text-muted text-sm">
            {{ t('auth.invite.description', { role: t(`roles.${invitation.role}`), email: invitation.email }) }}
          </p>
        </div>

        <UAlert v-if="failure" color="error" :title="failure" />

        <UButton
          v-if="loggedIn && sameAccount"
          :label="t('auth.invite.join')"
          block
          @click="onAccept"
        />
        <UAlert
          v-else-if="loggedIn"
          color="warning"
          variant="subtle"
          :title="t('auth.invite.otherAccount', { email: user?.email })"
          :description="t('auth.invite.otherAccountDescription')"
        />
        <UButton
          v-else-if="invitation.hasAccount"
          :label="t('auth.invite.signIn')"
          block
          :to="{ path: '/login', query: { redirect: here } }"
        />
        <UButton
          v-else
          :label="t('auth.register.title')"
          block
          :to="{ path: '/register', query: { invitation: token, email: invitation.email } }"
        />
      </template>
    </UPageCard>
  </div>
</template>
