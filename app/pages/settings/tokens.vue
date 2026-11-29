<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { toolProfiles } from '#shared/schemas/agents'
import { createTokenSchema, tokenExpirations, tokenScopes, type CreateTokenInput } from '#shared/schemas/workspaces'

const { current } = useWorkspaces()
const { user } = useUserSession()
const { canManage } = usePermissions()
const showAll = ref(false)
const { tokens, create, revoke } = useTokens(showAll)
const toast = useToast()
const { t, locale } = useI18n()

const state = reactive<CreateTokenInput>({ name: '', scopes: ['read'], toolProfile: 'full', expiresInDays: 90 })
const profileItems = computed(() => toolProfiles.map(profile => ({ label: t(`settings.toolProfile.name.${profile}`), description: t(`settings.toolProfile.hint.${profile}`), value: profile })))
const expirationItems = computed(() => [...tokenExpirations.map(days => ({ label: t('settings.tokens.days', { count: days }), value: days })), { label: t('settings.tokens.never'), value: null }])
const STALE_MS = 90 * 24 * 3600 * 1000

function tokenStatus(token: typeof tokens.value[number]) {
  const now = Date.now()
  if (token.expiresAt && new Date(token.expiresAt).getTime() < now) {
    return t('settings.tokens.expired')
  }
  const lastActivity = new Date(token.lastUsedAt ?? token.createdAt).getTime()
  return now - lastActivity > STALE_MS ? t('settings.tokens.stale') : null
}

async function onRevoke(id: string) {
  try {
    await revoke(id)
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}
const createdToken = ref('')
const mcpCommand = computed(() => `claude mcp add --transport http balise ${useRequestURL().origin}/mcp --header "Authorization: Bearer ${createdToken.value}"`)

async function onSubmit(event: FormSubmitEvent<CreateTokenInput>) {
  try {
    const token = await create(event.data)
    createdToken.value = token.token
    state.name = ''
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}
</script>

<template>
  <div v-if="current" class="space-y-6">
    <UPageCard
      :title="t('settings.nav.tokens')"
      :description="t('settings.tokens.description')"
      variant="naked"
      orientation="horizontal"
    >
      <UButton
        :label="t('settings.tokens.docs')"
        to="/api/v1/docs"
        target="_blank"
        external
        color="neutral"
        variant="outline"
        icon="i-lucide-book-open"
        class="w-fit lg:ms-auto"
      />
    </UPageCard>

    <UPageCard variant="subtle">
      <UForm
        :schema="createTokenSchema"
        :state="state"
        class="flex flex-wrap items-end gap-4"
        @submit="onSubmit"
      >
        <UFormField :label="t('common.name')" name="name">
          <UInput v-model="state.name" placeholder="Claude Code" />
        </UFormField>
        <UFormField :label="t('settings.tokens.scopes')" name="scopes">
          <UCheckboxGroup v-model="state.scopes" :items="[...tokenScopes]" orientation="horizontal" />
        </UFormField>
        <UFormField :label="t('settings.toolProfile.label')" name="toolProfile">
          <USelect v-model="state.toolProfile" :items="profileItems" class="w-40" />
        </UFormField>
        <UFormField :label="t('settings.tokens.expiresAfter')" name="expiresInDays">
          <USelect v-model="state.expiresInDays" :items="expirationItems" class="w-32" />
        </UFormField>
        <UButton type="submit" :label="t('settings.tokens.create')" />
      </UForm>

      <UAlert
        v-if="createdToken"
        color="success"
        variant="subtle"
        :title="t('settings.tokens.copy')"
        :close="true"
        @update:open="createdToken = ''"
      >
        <template #description>
          <p class="font-mono break-all">
            {{ createdToken }}
          </p>
          <p class="mt-2">
            {{ t('settings.tokens.connect') }}
          </p>
          <p class="font-mono break-all">
            {{ mcpCommand }}
          </p>
        </template>
      </UAlert>
    </UPageCard>

    <USwitch
      v-if="canManage"
      v-model="showAll"
      :label="t('settings.tokens.showAll')"
    />

    <UPageCard variant="subtle" :ui="{ container: 'p-0 sm:p-0 gap-y-0', wrapper: 'items-stretch' }">
      <p v-if="!tokens.length" class="p-4 text-sm text-muted">
        {{ t('settings.tokens.empty') }}
      </p>
      <ul v-else role="list" class="divide-y divide-default">
        <li v-for="token in tokens" :key="token.id" class="flex items-center justify-between gap-3 py-3 px-4 sm:px-6">
          <div class="text-sm min-w-0">
            <p class="text-highlighted font-medium truncate">
              {{ token.name }}
              <span v-if="token.userId !== user?.id" class="text-muted font-normal">· {{ token.userName }}</span>
              <UBadge
                v-if="tokenStatus(token)"
                :label="tokenStatus(token)!"
                icon="i-lucide-clock-alert"
                color="warning"
                variant="subtle"
                size="sm"
              />
            </p>
            <p class="text-muted">
              {{ token.scopes.join(', ') }} · {{ t(`settings.toolProfile.name.${token.toolProfile}`) }} · {{ token.lastUsedAt ? t('settings.tokens.lastUsed', { date: new Date(token.lastUsedAt).toLocaleString(locale) }) : t('settings.tokens.neverUsed') }} · {{ token.expiresAt ? t('settings.tokens.expires', { date: new Date(token.expiresAt).toLocaleDateString(locale) }) : t('settings.tokens.noExpiry') }}
            </p>
          </div>
          <UButton
            :label="t('settings.tokens.revoke')"
            icon="i-lucide-ban"
            color="error"
            variant="ghost"
            @click="onRevoke(token.id)"
          />
        </li>
      </ul>
    </UPageCard>
  </div>
</template>
