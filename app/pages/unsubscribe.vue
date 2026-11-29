<script setup lang="ts">
definePageMeta({ layout: false })

const route = useRoute()
const { t } = useI18n()
const { unsubscribe } = useEmailUnsubscribe()
const { loggedIn } = useUserSession()

useSeoMeta({ title: () => t('unsubscribe.title') })

const user = String(route.query.user ?? '')
const token = String(route.query.token ?? '')
const state = ref<'idle' | 'busy' | 'done'>('idle')
const error = ref('')

// Only on a click: mail scanners follow the links of an email.
async function confirm() {
  state.value = 'busy'
  error.value = ''
  try {
    await unsubscribe(user, token)
    state.value = 'done'
  } catch (cause) {
    error.value = errorMessage(cause)
    state.value = 'idle'
  }
}
</script>

<template>
  <div class="flex min-h-screen items-center justify-center p-4">
    <UPageCard class="w-full max-w-sm" :title="t('unsubscribe.title')" :description="state === 'done' ? t('unsubscribe.done') : t('unsubscribe.description')">
      <UAlert v-if="error" color="error" :title="error" />
      <UButton
        v-if="state !== 'done'"
        :label="t('unsubscribe.confirm')"
        icon="i-lucide-mail-x"
        :loading="state === 'busy'"
        :disabled="!user || !token"
        block
        @click="confirm"
      />
      <UButton
        :label="loggedIn ? t('unsubscribe.settings') : t('unsubscribe.login')"
        :to="loggedIn ? '/settings/notifications' : '/login'"
        color="neutral"
        variant="ghost"
        block
      />
    </UPageCard>
  </div>
</template>
