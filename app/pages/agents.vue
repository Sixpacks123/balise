<script setup lang="ts">
import type { AgentOverview } from '~/composables/useAgents'

const { t, n } = useI18n()
const { current } = useWorkspaces()
const { canSeeActivity } = usePermissions()
const { agents } = useAgentsOverview()

useSeoMeta({ title: () => t('agents.title') })

/** Rough estimate: about 4 bytes of JSON per token. */
function tokens(bytes: number) {
  return n(Math.round(bytes / 4), { notation: 'compact', maximumFractionDigits: 1 })
}

function stats(agent: AgentOverview) {
  return [
    { label: t('agents.stats.started'), value: n(agent.week.started) },
    { label: t('agents.stats.submitted'), value: n(agent.week.submitted) },
    { label: t('agents.stats.validated'), value: n(agent.week.validated) },
    { label: t('agents.stats.calls'), value: n(agent.week.calls) },
    { label: t('agents.stats.tokens'), value: tokens(agent.week.bytes) },
    { label: t('agents.stats.toolList'), value: tokens(agent.toolListBytes) }
  ]
}
</script>

<template>
  <UDashboardPanel id="agents">
    <template #header>
      <UDashboardNavbar :title="t('agents.title')">
        <template #leading>
          <UDashboardSidebarCollapse />
          <PageIcon icon="i-lucide-bot" color="accent" />
        </template>
        <template #right>
          <UButton
            :label="t('agents.manage')"
            icon="i-lucide-settings"
            to="/settings/agents"
            color="neutral"
            variant="outline"
          />
          <NotificationsButton />
        </template>
      </UDashboardNavbar>
    </template>

    <template #body>
      <UEmpty
        v-if="!agents.length"
        icon="i-lucide-bot"
        :title="t('agents.empty.title')"
        :description="t('agents.empty.description')"
        :actions="[{ label: t('agents.empty.action'), icon: 'i-lucide-plus', to: '/settings/agents' }]"
      />
      <div v-else class="grid items-start gap-4 sm:gap-6 lg:grid-cols-3">
        <div class="space-y-4 sm:space-y-6 lg:col-span-2">
          <UPageCard
            v-for="agent in agents"
            :key="agent.id"
            variant="subtle"
            :ui="{ container: 'gap-y-4' }"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <p class="flex items-center gap-2 font-medium text-highlighted">
                <UIcon name="i-lucide-bot" class="text-primary" />
                {{ agent.name }}
                <span class="text-sm font-normal text-muted">· {{ agent.ownerName ? t('settings.agents.for', { name: agent.ownerName }) : t('settings.agents.noOwner') }}</span>
              </p>
              <UBadge :label="t(`settings.agents.access.${agent.access}`)" color="neutral" variant="subtle" />
            </div>

            <dl class="grid grid-cols-3 gap-3 sm:grid-cols-6">
              <div v-for="stat in stats(agent)" :key="stat.label">
                <dt class="text-xs text-muted">
                  {{ stat.label }}
                </dt>
                <dd class="font-display text-lg font-semibold text-highlighted">
                  {{ stat.value }}
                </dd>
              </div>
            </dl>

            <div v-if="agent.week.byTool.length" class="grid gap-4 sm:grid-cols-2">
              <div>
                <p class="text-xs text-muted">
                  {{ t('agents.cost.tools') }}
                </p>
                <ul role="list" class="divide-y divide-default">
                  <li v-for="row in agent.week.byTool" :key="row.tool" class="flex items-center gap-2 py-1.5 text-sm">
                    <span class="truncate font-mono text-xs">{{ row.tool }}</span>
                    <span class="ms-auto shrink-0 text-muted">{{ t('agents.cost.tokens', { tokens: tokens(row.bytes), calls: n(row.calls) }) }}</span>
                  </li>
                </ul>
              </div>
              <div v-if="agent.week.byTask.length">
                <p class="text-xs text-muted">
                  {{ t('agents.cost.tasks') }}
                </p>
                <ul role="list" class="divide-y divide-default">
                  <li v-for="row in agent.week.byTask" :key="row.id">
                    <NuxtLink :to="taskPath(row.ref)" class="flex items-center gap-2 py-1.5 text-sm hover:text-highlighted">
                      <span class="text-muted shrink-0">{{ row.ref }}</span>
                      <span class="truncate">{{ row.title }}</span>
                      <span class="ms-auto shrink-0 text-muted">{{ t('agents.cost.tokens', { tokens: tokens(row.bytes), calls: n(row.calls) }) }}</span>
                    </NuxtLink>
                  </li>
                </ul>
              </div>
            </div>

            <p v-if="!agent.tasks.length" class="text-sm text-muted">
              {{ t('agents.idle') }}
            </p>
            <ul v-else role="list" class="divide-y divide-default">
              <li v-for="task in agent.tasks" :key="task.id">
                <NuxtLink :to="taskPath(task.ref)" class="flex items-center gap-2 py-2 text-sm hover:text-highlighted">
                  <UIcon :name="statusMeta[task.status].icon" :class="statusMeta[task.status].iconClass" />
                  <span class="text-muted shrink-0">{{ task.ref }}</span>
                  <span class="truncate">{{ task.title }}</span>
                  <UBadge
                    v-if="task.status === 'in_review'"
                    :label="t('agents.toReview')"
                    color="secondary"
                    variant="subtle"
                    size="sm"
                    class="ms-auto shrink-0"
                  />
                </NuxtLink>
              </li>
            </ul>
          </UPageCard>
          <p class="text-xs text-muted">
            {{ t('agents.statsHint') }}
          </p>
        </div>

        <ActivityFeed
          v-if="current && canSeeActivity"
          :workspace-id="current.id"
          agents
        />
      </div>
    </template>
  </UDashboardPanel>
</template>
