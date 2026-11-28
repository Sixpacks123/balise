<script setup lang="ts">
const { current, select } = useWorkspaces()
const { canSeeActivity } = usePermissions()
const { overview } = useOverview()
const createOpen = ref(false)

const today = new Date().toISOString().slice(0, 10)

async function open(workspaceId: string, path: string) {
  select(workspaceId)
  await navigateTo(path)
}
</script>

<template>
  <UDashboardPanel id="home">
    <template #header>
      <UDashboardNavbar title="Home">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>
        <template v-if="current" #right>
          <NotificationsButton />
        </template>
      </UDashboardNavbar>
    </template>

    <template #body>
      <UEmpty
        v-if="!current"
        icon="i-lucide-briefcase"
        title="No workspace yet"
        description="Create a workspace to start working with your team."
        :actions="[{ label: 'New workspace', icon: 'i-lucide-plus', onClick: () => { createOpen = true } }]"
      />
      <template v-else-if="overview">
        <HomeStats :overview="overview" />
        <HomeChart :weeks="overview.completedPerWeek" />

        <div class="grid lg:grid-cols-3 gap-4 sm:gap-6">
          <UPageCard
            title="My open tasks"
            description="Assigned to me in every workspace, by due date."
            variant="subtle"
            class="lg:col-span-2"
            :ui="{ container: 'gap-y-3' }"
          >
            <p v-if="!overview.openTasks.length" class="text-sm text-muted">
              Nothing left. Well done.
            </p>
            <ul v-else role="list" class="divide-y divide-default -my-1">
              <li v-for="task in overview.openTasks" :key="task.id">
                <button
                  type="button"
                  class="flex w-full items-center gap-3 py-2 text-sm text-start hover:bg-elevated/50 rounded-md px-1"
                  @click="open(task.workspaceId, `/projects/${task.projectKey}?task=${task.ref}`)"
                >
                  <UIcon :name="statusMeta[task.status].icon" class="size-4 text-muted shrink-0" />
                  <span class="text-muted shrink-0">{{ task.ref }}</span>
                  <span class="truncate flex-1 text-highlighted">{{ task.title }}</span>
                  <span class="text-xs text-dimmed shrink-0 hidden sm:inline">{{ task.workspaceName }}</span>
                  <UBadge
                    v-if="task.dueDate"
                    :label="task.dueDate"
                    :color="task.dueDate < today ? 'error' : 'neutral'"
                    variant="subtle"
                    size="sm"
                  />
                </button>
              </li>
            </ul>
          </UPageCard>

          <UPageCard
            title="My projects"
            description="Projects where tasks are assigned to me."
            variant="subtle"
            :ui="{ container: 'gap-y-3' }"
          >
            <p v-if="!overview.byProject.length" class="text-sm text-muted">
              No task assigned yet.
            </p>
            <ul v-else role="list" class="space-y-3">
              <li v-for="project in overview.byProject" :key="`${project.workspaceId}-${project.key}`">
                <button type="button" class="w-full text-start space-y-1.5" @click="open(project.workspaceId, `/projects/${project.key}`)">
                  <span class="flex items-center justify-between text-sm">
                    <span class="text-highlighted font-medium truncate">{{ project.name }}</span>
                    <span class="text-muted shrink-0">{{ project.done }}/{{ project.open + project.done }}</span>
                  </span>
                  <UProgress :model-value="project.done" :max="Math.max(project.open + project.done, 1)" size="sm" />
                  <span class="block text-xs text-dimmed">{{ project.workspaceName }} · {{ project.key }}</span>
                </button>
              </li>
            </ul>
          </UPageCard>
        </div>

        <ActivityFeed v-if="canSeeActivity" :workspace-id="current.id" class="w-full" />
      </template>
      <WorkspacesCreateModal v-model:open="createOpen" />
    </template>
  </UDashboardPanel>
</template>
