<script setup lang="ts">
definePageMeta({ layout: false })

const route = useRoute()
const { t } = useI18n()
const { verifyEmail } = useAuth()
const { loggedIn } = useUserSession()

const email = ref('')
const error = ref('')

onMounted(async () => {
  try {
    email.value = (await verifyEmail(String(route.query.token ?? ''))).email
  } catch (cause) {
    error.value = errorMessage(cause)
  }
})
</script>

<template>
  <div class="flex min-h-screen items-center justify-center p-4">
    <UPageCard class="w-full max-w-sm">
      <UAlert
        v-if="error"
        color="error"
        variant="subtle"
        icon="i-lucide-mail-x"
        :title="error"
        :description="t('auth.verifyEmail.failed')"
      />
      <UAlert
        v-else-if="email"
        color="success"
        variant="subtle"
        icon="i-lucide-mail-check"
        :title="t('auth.verifyEmail.done')"
        :description="email"
      />
      <UProgress v-else size="xs" />
      <UButton
        :to="loggedIn ? '/settings/profile' : '/login'"
        :label="loggedIn ? t('auth.verifyEmail.backToProfile') : t('auth.verifyEmail.signIn')"
        color="neutral"
        variant="outline"
        block
      />
    </UPageCard>
  </div>
</template>
