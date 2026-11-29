<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { deleteAccountSchema, gitlabAccountSchema, updateProfileSchema, type DeleteAccountInput, type GitlabAccountInput, type UpdateProfileInput } from '#shared/schemas/auth'

const { profile, update, sendEmailVerification, linkGitlab, unlinkGitlab, exportUrl, deleteAccount } = useProfile()
const { logout } = useAuth()
const { mergeRequests } = useMyMergeRequests()
const toReview = computed(() => mergeRequests.value.filter(m => m.reviewing).length)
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

const { run: runVerification, busy: sendingVerification } = useToastAction()

function onSendVerification() {
  return runVerification(async () => {
    const sent = await sendEmailVerification()
    toast.add(sent
      ? { title: t('profile.verify.sent', { email: profile.value?.email }), color: 'success' }
      : { title: t('profile.verify.notSent'), color: 'warning' })
  })
}

const gitlab = reactive<GitlabAccountInput>({ username: '' })

async function onGitlab(action: () => Promise<void>) {
  try {
    await action()
    gitlab.username = ''
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}

const deleteOpen = ref(false)
const deleteState = reactive<DeleteAccountInput>({ email: '' })

async function onDelete(event: FormSubmitEvent<DeleteAccountInput>) {
  try {
    await deleteAccount(event.data)
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}
</script>

<template>
  <div class="space-y-6">
    <UAlert
      v-if="profile && !profile.emailVerified"
      color="warning"
      variant="subtle"
      icon="i-lucide-mail-warning"
      :title="t('profile.verify.title')"
      :description="t('profile.verify.description', { email: profile.email })"
      :actions="[{ label: t('profile.verify.send'), color: 'neutral', variant: 'outline', loading: sendingVerification, onClick: onSendVerification }]"
    />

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
      :title="t('profile.gitlab.title')"
      :description="t('profile.gitlab.description')"
      variant="subtle"
      orientation="horizontal"
    >
      <div v-if="profile?.gitlabLinked" class="flex flex-wrap items-center justify-end gap-2 lg:ms-auto">
        <UBadge
          icon="i-lucide-gitlab"
          :label="profile.gitlabUsername ? `@${profile.gitlabUsername}` : t('profile.gitlab.linked')"
          color="neutral"
          variant="subtle"
        />
        <UButton
          :label="t('nav.mergeRequests')"
          icon="i-lucide-git-pull-request"
          color="neutral"
          variant="outline"
          to="/merge-requests"
        >
          <template v-if="toReview" #trailing>
            <UBadge :label="String(toReview)" size="sm" variant="subtle" />
          </template>
        </UButton>
        <UButton
          :label="t('profile.gitlab.unlink')"
          icon="i-lucide-unlink"
          color="neutral"
          variant="ghost"
          @click="onGitlab(unlinkGitlab)"
        />
      </div>
      <UForm
        v-else
        :schema="gitlabAccountSchema"
        :state="gitlab"
        class="flex items-start gap-2 lg:ms-auto"
        @submit="onGitlab(() => linkGitlab(gitlab))"
      >
        <UFormField name="username">
          <UInput v-model="gitlab.username" :placeholder="t('profile.gitlab.username')" />
        </UFormField>
        <UButton type="submit" :label="t('profile.gitlab.link')" />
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

    <UPageCard
      :title="t('profile.data.title')"
      :description="t('profile.data.description')"
      variant="subtle"
      orientation="horizontal"
    >
      <UButton
        :label="t('profile.data.download')"
        icon="i-lucide-download"
        color="neutral"
        variant="outline"
        :to="exportUrl"
        external
        download
        class="w-fit lg:ms-auto"
      />
    </UPageCard>

    <UPageCard
      :title="t('profile.delete.title')"
      :description="t('profile.delete.description')"
      variant="subtle"
      orientation="horizontal"
    >
      <UButton
        :label="t('profile.delete.button')"
        icon="i-lucide-trash"
        color="error"
        class="w-fit lg:ms-auto"
        @click="deleteOpen = true"
      />
    </UPageCard>

    <UModal v-model:open="deleteOpen" :title="t('profile.delete.title')" :description="t('profile.delete.confirm')">
      <template #body>
        <UForm
          id="delete-account"
          :schema="deleteAccountSchema"
          :state="deleteState"
          @submit="onDelete"
        >
          <UFormField name="email" :label="t('profile.delete.typeEmail', { email: profile?.email })">
            <UInput
              v-model="deleteState.email"
              type="email"
              autocomplete="off"
              class="w-full"
            />
          </UFormField>
        </UForm>
      </template>
      <template #footer>
        <div class="flex justify-end gap-2 w-full">
          <UButton
            :label="t('common.cancel')"
            color="neutral"
            variant="ghost"
            @click="deleteOpen = false"
          />
          <UButton
            type="submit"
            form="delete-account"
            :label="t('profile.delete.button')"
            icon="i-lucide-trash"
            color="error"
            :disabled="deleteState.email.trim().toLowerCase() !== profile?.email"
          />
        </div>
      </template>
    </UModal>
  </div>
</template>
