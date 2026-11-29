<script setup lang="ts">
const { t, locale } = useI18n()
const { select } = useWorkspaces()
const { next, count, status, start } = useWhatsNext()
const { run } = useToastAction()

useSeoMeta({ title: () => t('next.title') })

async function open(workspaceId: string, path: string) {
  select(workspaceId)
  await navigateTo(path)
}

function startTask(task: { workspaceId: string, id: string, ref: string }) {
  return run(() => start(task), t('next.started', { ref: task.ref }))
}

const reasonColors = { overdue: 'error', today: 'warning', in_progress: 'info' } as const
const age = (date: string) => new Intl.RelativeTimeFormat(locale.value, { numeric: 'auto' }).format(-daysSince(date), 'day')
</script>

<template>
  <UDashboardPanel id="next">
    <template #header>
      <UDashboardNavbar :title="t('next.title')">
        <template #leading>
          <UDashboardSidebarCollapse />
          <PageIcon icon="i-lucide-zap" color="accent" />
        </template>
        <template #right>
          <NotificationsButton />
        </template>
      </UDashboardNavbar>
    </template>

    <template #body>
      <UEmpty
        v-if="!next || !count"
        :icon="status === 'pending' ? 'i-lucide-loader' : 'i-lucide-coffee'"
        :title="t('next.empty.title')"
        :description="t('next.empty.description')"
      />
      <div v-else class="max-w-4xl space-y-4 sm:space-y-6">
        <NextSection
          v-if="next.blocking.length"
          :title="t('next.blocking.title')"
          :description="t('next.blocking.description')"
          icon="i-lucide-octagon-alert"
          :count="next.blocking.length"
        >
          <li v-for="task in next.blocking" :key="task.id" class="flex items-center gap-3 py-2 text-sm">
            <UIcon :name="statusMeta[task.status].icon" class="size-4 shrink-0 text-muted" />
            <div class="min-w-0 flex-1">
              <p class="flex items-center gap-2">
                <span class="shrink-0 text-muted">{{ task.ref }}</span>
                <span class="truncate text-highlighted">{{ task.title }}</span>
              </p>
              <p class="truncate text-xs text-dimmed">
                {{ task.blocks.map(blocked => t('next.blocking.blocks', { ref: blocked.ref, name: blocked.assignee })).join(' · ') }} · {{ task.workspaceName }}
              </p>
            </div>
            <span v-if="task.dueDate" class="shrink-0 text-xs text-muted">{{ shortDate(task.dueDate, locale) }}</span>
            <UButton
              v-if="task.status !== 'in_progress'"
              :label="t('next.start')"
              icon="i-lucide-play"
              color="neutral"
              variant="outline"
              size="xs"
              @click="startTask(task)"
            />
            <UButton
              :label="t('next.open')"
              color="neutral"
              variant="ghost"
              size="xs"
              @click="open(task.workspaceId, taskPath(task.ref))"
            />
          </li>
        </NextSection>

        <NextSection
          v-if="next.pipelines.length"
          :title="t('next.pipelines.title')"
          :description="t('next.pipelines.description')"
          icon="i-lucide-circle-x"
          :count="next.pipelines.length"
        >
          <li v-for="pipeline in next.pipelines" :key="pipeline.id" class="flex items-center gap-3 py-2 text-sm">
            <UIcon name="i-lucide-circle-x" class="size-4 shrink-0 text-error" />
            <div class="min-w-0 flex-1">
              <p class="truncate text-highlighted">
                {{ pipeline.title }}
              </p>
              <p class="flex items-center gap-1.5 truncate text-xs text-dimmed">
                <span>{{ pipeline.projectKey }}</span>
                <template v-if="pipeline.branch">
                  · <span class="truncate font-mono">{{ pipeline.branch }}</span>
                </template>
                · {{ pipeline.workspaceName }}
              </p>
            </div>
            <UButton
              v-if="pipeline.mergeRequest"
              :label="`!${pipeline.mergeRequest.iid}`"
              :to="pipeline.mergeRequest.url"
              target="_blank"
              color="neutral"
              variant="ghost"
              size="xs"
            />
            <UButton
              :label="t('next.pipelines.open')"
              trailing-icon="i-lucide-arrow-up-right"
              :to="pipeline.url"
              target="_blank"
              color="neutral"
              variant="outline"
              size="xs"
            />
          </li>
        </NextSection>

        <NextSection
          v-if="next.toReview.length"
          :title="t('next.toReview.title')"
          :description="t('next.toReview.description')"
          icon="i-lucide-eye"
          :count="next.toReview.length"
        >
          <li v-for="mergeRequest in next.toReview" :key="mergeRequest.id" class="flex items-center gap-3 py-2 text-sm">
            <UIcon name="i-lucide-git-pull-request" class="size-4 shrink-0 text-muted" />
            <div class="min-w-0 flex-1">
              <p class="truncate text-highlighted">
                {{ mergeRequest.title }}
              </p>
              <p class="truncate text-xs text-dimmed">
                {{ mergeRequest.projectKey }} !{{ mergeRequest.iid }}<template v-if="mergeRequest.author">
                  · @{{ mergeRequest.author }}
                </template> · {{ mergeRequest.workspaceName }}
              </p>
            </div>
            <span class="shrink-0 text-xs" :class="daysSince(mergeRequest.openedAt) >= staleMergeRequestDays ? 'text-warning' : 'text-muted'">
              {{ t('gitlab.mergeRequest.opened', { when: age(mergeRequest.openedAt) }) }}
            </span>
            <UButton
              :label="t('next.toReview.open')"
              trailing-icon="i-lucide-arrow-up-right"
              :to="mergeRequest.url"
              target="_blank"
              color="neutral"
              variant="outline"
              size="xs"
            />
          </li>
        </NextSection>

        <NextSection
          v-if="next.mergeRequests.length"
          :title="t('next.mergeRequests.title')"
          :description="t('next.mergeRequests.description')"
          icon="i-lucide-git-pull-request-arrow"
          :count="next.mergeRequests.length"
        >
          <li v-for="mergeRequest in next.mergeRequests" :key="mergeRequest.id" class="flex items-center gap-3 py-2 text-sm">
            <UIcon name="i-lucide-git-pull-request" class="size-4 shrink-0 text-muted" />
            <div class="min-w-0 flex-1">
              <p class="truncate text-highlighted">
                {{ mergeRequest.title }}
              </p>
              <p class="truncate text-xs text-dimmed">
                {{ mergeRequest.projectKey }} !{{ mergeRequest.iid }} · {{ mergeRequest.workspaceName }}
              </p>
            </div>
            <UBadge
              :label="t(`gitlab.mergeStatus.${mergeRequest.mergeStatus}`)"
              :color="mergeStatusColors[mergeRequest.mergeStatus] ?? 'neutral'"
              variant="subtle"
              size="sm"
            />
            <UButton
              :label="t('next.mergeRequests.open')"
              trailing-icon="i-lucide-arrow-up-right"
              :to="mergeRequest.url"
              target="_blank"
              color="neutral"
              variant="outline"
              size="xs"
            />
          </li>
        </NextSection>

        <NextSection
          v-if="next.tasks.length"
          :title="t('next.tasks.title')"
          :description="t('next.tasks.description')"
          icon="i-lucide-square-check"
          :count="next.tasks.length"
        >
          <li v-for="task in next.tasks" :key="task.id" class="flex items-center gap-3 py-2 text-sm">
            <UIcon :name="statusMeta[task.status].icon" class="size-4 shrink-0 text-muted" />
            <span class="shrink-0 text-muted">{{ task.ref }}</span>
            <span class="flex-1 truncate text-highlighted">{{ task.title }}</span>
            <span class="hidden shrink-0 text-xs text-dimmed sm:inline">{{ task.workspaceName }}</span>
            <span v-if="task.dueDate && task.reason === 'overdue'" class="shrink-0 text-xs text-error">{{ shortDate(task.dueDate, locale) }}</span>
            <UBadge
              :label="t(`next.tasks.reasons.${task.reason}`)"
              :color="reasonColors[task.reason]"
              variant="subtle"
              size="sm"
            />
            <UButton
              v-if="task.status !== 'in_progress'"
              :label="t('next.start')"
              icon="i-lucide-play"
              color="neutral"
              variant="outline"
              size="xs"
              @click="startTask(task)"
            />
            <UButton
              :label="t('next.open')"
              color="neutral"
              variant="ghost"
              size="xs"
              @click="open(task.workspaceId, taskPath(task.ref))"
            />
          </li>
        </NextSection>

        <NextSection
          v-if="next.todos.length"
          :title="t('next.todos.title')"
          :description="t('next.todos.description')"
          icon="i-lucide-list-todo"
          :count="next.todos.length"
        >
          <li v-for="todo in next.todos" :key="todo.id" class="flex items-center gap-3 py-2 text-sm">
            <UIcon name="i-lucide-circle" class="size-4 shrink-0 text-muted" />
            <span class="flex-1 truncate text-highlighted">{{ todo.title }}</span>
            <span class="hidden shrink-0 text-xs text-dimmed sm:inline">{{ todo.workspaceName }}</span>
            <span v-if="todo.dueDate" class="shrink-0 text-xs text-muted">{{ shortDate(todo.dueDate, locale) }}</span>
            <UButton
              :label="t('next.open')"
              color="neutral"
              variant="ghost"
              size="xs"
              @click="open(todo.workspaceId, '/tasks?tab=todos')"
            />
          </li>
        </NextSection>
      </div>

      <UAlert
        v-if="next && !next.gitlabLinked"
        class="max-w-4xl"
        icon="i-simple-icons-gitlab"
        color="neutral"
        variant="subtle"
        :description="t('next.gitlabNotLinked')"
        :actions="[{ label: t('mergeRequests.notLinked.action'), to: '/settings/profile', color: 'neutral', variant: 'outline' }]"
      />
    </template>
  </UDashboardPanel>
</template>
