<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { updateProfileSchema, type UpdateProfileInput } from '#shared/schemas/auth'

const { profile, update } = useProfile()
const { logout } = useAuth()
const toast = useToast()
const { t, locale, locales, setLocale } = useI18n()

const localeItems = computed(() => locales.value.map(item => ({ label: item.name, value: item.code })))

const state = reactive<UpdateProfileInput>({ name: '', email: '' })
watch(profile, (value) => {
  if (value) {
    Object.assign(state, { name: value.name, email: value.email })
  }
}, { immediate: true })

async function onProfile(event: FormSubmitEvent<UpdateProfileInput>) {
  try {
    await update(event.data)
    toast.add({ title: t('profile.updated'), color: 'success' })
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}
</script>

<template>
  <div class="space-y-6">
    <UForm :schema="updateProfileSchema" :state="state" @submit="onProfile">
      <UPageCard
        :title="t('profile.title')"
        :description="t('profile.description')"
        variant="naked"
        orientation="horizontal"
        class="mb-4"
      >
        <UButton
          type="submit"
          :label="t('profile.save')"
          color="neutral"
          class="w-fit lg:ms-auto"
        />
      </UPageCard>

      <UPageCard variant="subtle">
        <UFormField
          name="name"
          :label="t('profile.name')"
          required
          class="flex max-sm:flex-col justify-between items-start gap-4"
        >
          <UInput v-model="state.name" autocomplete="name" />
        </UFormField>
        <USeparator />
        <UFormField
          name="email"
          :label="t('profile.email')"
          :description="t('profile.emailHelp')"
          required
          class="flex max-sm:flex-col justify-between items-start gap-4"
        >
          <UInput v-model="state.email" type="email" autocomplete="email" />
        </UFormField>
      </UPageCard>
    </UForm>

    <UPageCard
      :title="t('profile.language.title')"
      :description="t('profile.language.description')"
      variant="subtle"
      orientation="horizontal"
    >
      <USelect
        :model-value="locale"
        :items="localeItems"
        class="w-40 lg:ms-auto"
        @update:model-value="setLocale"
      />
    </UPageCard>

    <UPageCard
      :title="t('profile.session.title')"
      :description="t('profile.session.description')"
      variant="subtle"
      orientation="horizontal"
    >
      <UButton
        :label="t('profile.session.logout')"
        icon="i-lucide-log-out"
        color="neutral"
        variant="outline"
        class="w-fit lg:ms-auto"
        @click="logout"
      />
    </UPageCard>
  </div>
</template>
