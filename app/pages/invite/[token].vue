<script setup lang="ts">
definePageMeta({ layout: false })

const route = useRoute()
const token = String(route.params.token)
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
        title="This invitation is not valid"
        description="It may have expired or been canceled. Ask for a new one."
      />
      <template v-else-if="invitation">
        <div class="space-y-1">
          <h1 class="text-xl font-semibold text-highlighted">
            Join {{ invitation.workspaceName }}
          </h1>
          <p class="text-muted text-sm">
            You are invited as {{ invitation.role }} with {{ invitation.email }}.
          </p>
        </div>

        <UAlert v-if="failure" color="error" :title="failure" />

        <UButton
          v-if="loggedIn && sameAccount"
          label="Join workspace"
          block
          @click="onAccept"
        />
        <UAlert
          v-else-if="loggedIn"
          color="warning"
          variant="subtle"
          :title="`You are signed in as ${user?.email}`"
          description="Sign out, then open this link again with the invited account."
        />
        <UButton
          v-else-if="invitation.hasAccount"
          label="Sign in to join"
          block
          :to="{ path: '/login', query: { redirect: here } }"
        />
        <UButton
          v-else
          label="Create your account"
          block
          :to="{ path: '/register', query: { invitation: token, email: invitation.email } }"
        />
      </template>
    </UPageCard>
  </div>
</template>
