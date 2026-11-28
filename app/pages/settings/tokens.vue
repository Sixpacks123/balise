<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { createTokenSchema, tokenScopes, type CreateTokenInput } from '#shared/schemas/workspaces'

const { current } = useWorkspaces()
const workspaceId = computed(() => current.value?.id)
const toast = useToast()

const { data: tokens, refresh } = useFetch(() => `/api/workspaces/${workspaceId.value}/tokens`, {
  default: () => [],
  immediate: !!workspaceId.value,
  watch: [workspaceId]
})

const state = reactive<CreateTokenInput>({ name: '', scopes: ['read'] })
const createdToken = ref('')
const mcpCommand = computed(() => `claude mcp add --transport http balise ${useRequestURL().origin}/mcp --header "Authorization: Bearer ${createdToken.value}"`)

async function onSubmit(event: FormSubmitEvent<CreateTokenInput>) {
  try {
    const token = await $fetch(`/api/workspaces/${workspaceId.value}/tokens`, { method: 'POST', body: event.data })
    createdToken.value = token.token
    state.name = ''
    await refresh()
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}

async function revoke(id: string) {
  await $fetch(`/api/workspaces/${workspaceId.value}/tokens/${id}`, { method: 'DELETE' })
  await refresh()
}
</script>

<template>
  <div v-if="workspaceId" class="space-y-6">
    <UPageCard
      title="API tokens"
      description="Tokens for the CLI and the MCP server, limited to this workspace and to your role."
      variant="naked"
      orientation="horizontal"
    >
      <UButton
        label="API documentation"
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
        <UFormField label="Name" name="name">
          <UInput v-model="state.name" placeholder="Claude Code" />
        </UFormField>
        <UFormField label="Scopes" name="scopes">
          <UCheckboxGroup v-model="state.scopes" :items="[...tokenScopes]" orientation="horizontal" />
        </UFormField>
        <UButton type="submit" label="Create token" color="neutral" />
      </UForm>

      <UAlert
        v-if="createdToken"
        color="success"
        variant="subtle"
        title="Copy this token now, it will not be shown again."
        :close="true"
        @update:open="createdToken = ''"
      >
        <template #description>
          <p class="font-mono break-all">
            {{ createdToken }}
          </p>
          <p class="mt-2">
            Connect Claude Code to this workspace:
          </p>
          <p class="font-mono break-all">
            {{ mcpCommand }}
          </p>
        </template>
      </UAlert>
    </UPageCard>

    <UPageCard variant="subtle" :ui="{ container: 'p-0 sm:p-0 gap-y-0', wrapper: 'items-stretch' }">
      <p v-if="!tokens.length" class="p-4 text-sm text-muted">
        No tokens yet.
      </p>
      <ul v-else role="list" class="divide-y divide-default">
        <li v-for="token in tokens" :key="token.id" class="flex items-center justify-between gap-3 py-3 px-4 sm:px-6">
          <div class="text-sm min-w-0">
            <p class="text-highlighted font-medium truncate">
              {{ token.name }}
            </p>
            <p class="text-muted">
              {{ token.scopes.join(', ') }} · {{ token.lastUsedAt ? `last used ${new Date(token.lastUsedAt).toLocaleString()}` : 'never used' }}
            </p>
          </div>
          <UButton
            label="Revoke"
            color="error"
            variant="ghost"
            @click="revoke(token.id)"
          />
        </li>
      </ul>
    </UPageCard>
  </div>
</template>
