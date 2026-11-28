<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { changePasswordSchema, updateProfileSchema, type ChangePasswordInput, type UpdateProfileInput } from '#shared/schemas/auth'

const { profile, update, changePassword } = useProfile()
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

const password = reactive<ChangePasswordInput>({ currentPassword: '', newPassword: '' })

async function onProfile(event: FormSubmitEvent<UpdateProfileInput>) {
  try {
    await update(event.data)
    toast.add({ title: t('profile.updated'), color: 'success' })
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}

async function onPassword(event: FormSubmitEvent<ChangePasswordInput>) {
  try {
    await changePassword(event.data)
    Object.assign(password, { currentPassword: '', newPassword: '' })
    toast.add({ title: t('profile.password.changed'), color: 'success' })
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

    <UPageCard :title="t('profile.password.title')" :description="t('profile.password.description')" variant="subtle">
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
            :placeholder="t('profile.password.current')"
            autocomplete="current-password"
            class="w-full"
          />
        </UFormField>
        <UFormField name="newPassword">
          <UInput
            v-model="password.newPassword"
            type="password"
            :placeholder="t('profile.password.new')"
            autocomplete="new-password"
            class="w-full"
          />
        </UFormField>
        <UButton
          type="submit"
          :label="t('profile.password.submit')"
          color="neutral"
          class="w-fit"
        />
      </UForm>
    </UPageCard>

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
