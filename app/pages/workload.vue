<script setup lang="ts">
const { t, d } = useI18n()
const { user } = useUserSession()
const { canEdit, canManage, canSeeActivity } = usePermissions()
const { workload, status, reassign } = useWorkload()
const { remove } = useAbsences()
const { run } = useToastAction()

useSeoMeta({ title: () => t('workload.title') })

const absenceOpen = ref(false)
const memberItems = computed(() => [
  { label: t('tasks.unassigned'), icon: 'i-lucide-user-x', value: null },
  ...workload.value.map(member => ({ label: member.name, avatar: { alt: member.name, color: avatarColor(member.name) }, value: member.userId }))
])

function period(absence: { startDate: string, endDate: string }) {
  const format = (value: string) => d(new Date(`${value}T00:00:00`), { day: 'numeric', month: 'short' })
  return absence.startDate === absence.endDate ? format(absence.startDate) : t('workload.period', { from: format(absence.startDate), to: format(absence.endDate) })
}

function canRemove(member: WorkloadRow) {
  return canManage.value || member.userId === user.value?.id
}
</script>

<template>
  <UDashboardPanel id="workload">
    <template #header>
      <UDashboardNavbar :title="t('workload.title')">
        <template #leading>
          <UDashboardSidebarCollapse />
          <PageIcon icon="i-lucide-gauge" color="warning" />
        </template>
        <template #right>
          <UButton
            v-if="canEdit"
            :label="t('workload.absence.add')"
            icon="i-lucide-plane"
            @click="absenceOpen = true"
          />
          <NotificationsButton />
        </template>
      </UDashboardNavbar>
    </template>

    <template #body>
      <UEmpty
        v-if="!canSeeActivity"
        icon="i-lucide-lock"
        :title="t('workload.guest')"
      />
      <UEmpty
        v-else-if="!workload.length"
        :icon="status === 'pending' ? 'i-lucide-loader' : 'i-lucide-gauge'"
        :title="t('workload.empty')"
      />
      <div v-else class="max-w-4xl space-y-2">
        <p class="text-sm text-muted">
          {{ t('workload.description') }}
        </p>
        <UCollapsible v-for="member in workload" :key="member.userId" class="rounded-md border border-default">
          <template #default="{ open }">
            <button type="button" class="flex w-full flex-wrap items-center gap-2 p-3 text-start hover:bg-elevated/50">
              <UIcon :name="open ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'" class="size-4 text-muted" />
              <UAvatar :alt="member.name" :color="avatarColor(member.name)" size="sm" />
              <span class="me-auto font-medium text-highlighted">{{ member.name }}</span>
              <UBadge
                v-if="member.tasks.some(task => task.duringAbsence)"
                :label="t('workload.dueWhileAway', member.tasks.filter(task => task.duringAbsence).length)"
                icon="i-lucide-triangle-alert"
                color="warning"
                variant="subtle"
              />
              <UBadge
                :label="t('workload.overdue', { count: member.overdue })"
                :color="member.overdue ? 'error' : 'neutral'"
                variant="subtle"
              />
              <UBadge
                :label="t('workload.week', { count: member.dueThisWeek })"
                :color="member.dueThisWeek ? 'info' : 'neutral'"
                variant="subtle"
              />
              <UBadge :label="t('workload.later', { count: member.later })" color="neutral" variant="subtle" />
            </button>
          </template>

          <template #content>
            <div class="space-y-3 border-t border-default p-3">
              <div v-if="member.absences.length" class="flex flex-wrap items-center gap-2">
                <UBadge
                  v-for="absence in member.absences"
                  :key="absence.id"
                  icon="i-lucide-plane"
                  color="neutral"
                  variant="outline"
                >
                  {{ period(absence) }}<template v-if="absence.note">
                    · {{ absence.note }}
                  </template>
                  <UButton
                    v-if="canRemove(member)"
                    icon="i-lucide-x"
                    size="xs"
                    color="neutral"
                    variant="link"
                    :aria-label="t('workload.absence.remove')"
                    @click="run(() => remove(absence.id), t('workload.absence.removed'))"
                  />
                </UBadge>
              </div>
              <p v-if="!member.tasks.length" class="text-sm text-muted">
                {{ t('workload.noTasks') }}
              </p>
              <ul v-else role="list" class="divide-y divide-default">
                <li v-for="task in member.tasks" :key="task.id" class="flex flex-wrap items-center gap-3 py-2">
                  <ULink :to="taskPath(task.ref)" class="flex min-w-0 flex-1 items-center gap-2 text-sm">
                    <span class="shrink-0 text-muted">{{ task.ref }}</span>
                    <span class="truncate text-highlighted">{{ task.title }}</span>
                  </ULink>
                  <UTooltip v-if="task.duringAbsence" :text="t('workload.taskWhileAway')">
                    <UIcon name="i-lucide-triangle-alert" class="size-4 text-warning" />
                  </UTooltip>
                  <TasksDueDate v-if="task.dueDate" :date="task.dueDate" />
                  <USelect
                    v-if="canEdit"
                    :model-value="member.userId"
                    :items="memberItems"
                    :aria-label="t('workload.reassign')"
                    size="xs"
                    class="w-40"
                    @update:model-value="value => run(() => reassign(task.id, value as string | null), t('workload.reassigned', { ref: task.ref }))"
                  />
                </li>
              </ul>
            </div>
          </template>
        </UCollapsible>
      </div>

      <WorkloadAbsenceModal v-model:open="absenceOpen" :members="workload" />
    </template>
  </UDashboardPanel>
</template>
