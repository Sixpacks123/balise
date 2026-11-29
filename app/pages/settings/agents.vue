<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { agentAccesses, createAgentSchema, toolProfiles, type AgentAccess, type CreateAgentInput, type ToolProfile } from '#shared/schemas/agents'
import type { AgentItem } from '~/composables/useAgents'

const { current } = useWorkspaces()
const { user } = useUserSession()
const { canEdit, canManage } = usePermissions()
const { agents, create, update, regenerateToken, remove } = useAgents()
const { projects } = useProjects()
const toast = useToast()
const { t, locale } = useI18n()

const state = reactive<{ name: string, access: AgentAccess, toolProfile: ToolProfile, projectIds: string[] }>({ name: '', access: 'contribute', toolProfile: 'full', projectIds: [] })
const accessItems = computed(() => agentAccesses.map(access => ({ label: t(`settings.agents.access.${access}`), description: t(`settings.agents.accessHint.${access}`), value: access })))
const profileItems = computed(() => toolProfiles.map(profile => ({ label: t(`settings.toolProfile.name.${profile}`), description: t(`settings.toolProfile.hint.${profile}`), value: profile })))
const projectItems = computed(() => projects.value.map(project => ({ label: `${project.key} · ${project.name}`, value: project.id })))
const projectKey = (id: string) => projects.value.find(project => project.id === id)?.key ?? '?'

const createdToken = ref('')
const mcpCommand = computed(() => `claude mcp add --transport http balise ${useRequestURL().origin}/mcp --header "Authorization: Bearer ${createdToken.value}"`)

const canChange = (agent: AgentItem) => agent.ownerId === user.value?.id || canManage.value

async function attempt(action: () => Promise<unknown>) {
  try {
    await action()
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}

function onSubmit(event: FormSubmitEvent<CreateAgentInput>) {
  return attempt(async () => {
    const agent = await create({ ...event.data, projectIds: state.projectIds.length ? state.projectIds : null })
    createdToken.value = agent.token
    state.name = ''
    state.projectIds = []
  })
}

function onAccess(agent: AgentItem, access: AgentAccess) {
  return attempt(() => update(agent.id, { access }))
}

function onToolProfile(agent: AgentItem, toolProfile: ToolProfile) {
  return attempt(() => update(agent.id, { toolProfile }))
}

function onRegenerate(agent: AgentItem) {
  return attempt(async () => {
    createdToken.value = (await regenerateToken(agent.id)).token
  })
}
</script>

<template>
  <div v-if="current" class="space-y-6">
    <UPageCard
      :title="t('settings.nav.agents')"
      :description="t('settings.agents.description')"
      variant="naked"
    />

    <UPageCard v-if="canEdit" variant="subtle">
      <UForm
        :schema="createAgentSchema"
        :state="state"
        class="space-y-4"
        @submit="onSubmit"
      >
        <div class="flex flex-wrap items-end gap-4">
          <UFormField :label="t('common.name')" name="name">
            <UInput v-model="state.name" placeholder="Claude Code" />
          </UFormField>
          <UFormField :label="t('settings.agents.accessLabel')" name="access">
            <USelect v-model="state.access" :items="accessItems" class="w-40" />
          </UFormField>
          <UFormField :label="t('settings.toolProfile.label')" name="toolProfile">
            <USelect v-model="state.toolProfile" :items="profileItems" class="w-40" />
          </UFormField>
          <UFormField :label="t('settings.agents.projects')" :hint="t('settings.agents.allProjectsHint')" name="projectIds">
            <USelectMenu
              v-model="state.projectIds"
              :items="projectItems"
              value-key="value"
              multiple
              :placeholder="t('settings.agents.allProjects')"
              class="w-56"
            />
          </UFormField>
        </div>
        <p class="text-sm text-muted">
          {{ t(`settings.agents.accessHint.${state.access}`) }}
        </p>
        <UButton type="submit" icon="i-lucide-bot" :label="t('settings.agents.create')" />
      </UForm>

      <UAlert
        v-if="createdToken"
        color="success"
        variant="subtle"
        :title="t('settings.agents.copy')"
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

    <UPageCard variant="subtle" :ui="{ container: 'p-0 sm:p-0 gap-y-0', wrapper: 'items-stretch' }">
      <p v-if="!agents.length" class="p-4 text-sm text-muted">
        {{ t('settings.agents.empty') }}
      </p>
      <ul v-else role="list" class="divide-y divide-default">
        <li v-for="agent in agents" :key="agent.id" class="flex flex-wrap items-center justify-between gap-3 py-3 px-4 sm:px-6">
          <div class="text-sm min-w-0">
            <p class="text-highlighted font-medium truncate flex items-center gap-2">
              <UIcon name="i-lucide-bot" class="text-primary shrink-0" />
              {{ agent.name }}
              <span class="text-muted font-normal">· {{ agent.ownerName ? t('settings.agents.for', { name: agent.ownerName }) : t('settings.agents.noOwner') }}</span>
            </p>
            <p class="text-muted">
              {{ agent.projectIds ? agent.projectIds.map(projectKey).join(', ') : t('settings.agents.allProjects') }}
              · {{ agent.lastUsedAt ? t('settings.tokens.lastUsed', { date: new Date(agent.lastUsedAt).toLocaleString(locale) }) : t('settings.tokens.neverUsed') }}
            </p>
          </div>
          <div class="flex items-center gap-1">
            <USelect
              :model-value="agent.access"
              :items="accessItems"
              :disabled="!canChange(agent)"
              class="w-36"
              @update:model-value="onAccess(agent, $event as AgentAccess)"
            />
            <USelect
              :model-value="agent.toolProfile"
              :items="profileItems"
              :disabled="!canChange(agent)"
              :aria-label="t('settings.toolProfile.label')"
              class="w-36"
              @update:model-value="onToolProfile(agent, $event as ToolProfile)"
            />
            <template v-if="canChange(agent)">
              <UButton
                :label="t('settings.agents.regenerate')"
                icon="i-lucide-refresh-cw"
                color="neutral"
                variant="ghost"
                @click="onRegenerate(agent)"
              />
              <UButton
                :aria-label="t('common.delete')"
                icon="i-lucide-trash-2"
                color="error"
                variant="ghost"
                @click="attempt(() => remove(agent.id))"
              />
            </template>
          </div>
        </li>
      </ul>
    </UPageCard>
  </div>
</template>
