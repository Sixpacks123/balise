<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

const { t, d } = useI18n()
const route = useRoute()
const router = useRouter()
const { user } = useUserSession()
const { members } = useMembers()
const { projects } = useProjects()
const { timeUrl } = useExports()
const duration = useDuration()

useSeoMeta({ title: () => t('time.week.title') })

const start = computed(() => weekStart(typeof route.query.week === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(route.query.week) ? route.query.week : localDay()))
const days = computed(() => Array.from({ length: 7 }, (_, i) => localDay(i, new Date(`${start.value}T00:00:00`))))
const end = computed(() => days.value[6]!)

function goTo(week: string) {
  router.replace({ query: { ...route.query, week: week === weekStart(localDay()) ? undefined : week } })
}

const { entries } = useTimeEntries(() => ({ userId: user.value?.id, from: start.value, to: end.value }))

type Row = { taskId: string, ref: string, title: string, project: string, minutes: number[], total: number }

const rows = computed(() => {
  const byTask = new Map<string, Row>()
  for (const entry of entries.value) {
    const row = byTask.get(entry.taskId) ?? { taskId: entry.taskId, ref: entry.ref, title: entry.taskTitle, project: entry.projectName, minutes: days.value.map(() => 0), total: 0 }
    row.minutes[days.value.indexOf(entry.date)]! += entry.minutes
    row.total += entry.minutes
    byTask.set(entry.taskId, row)
  }
  return [...byTask.values()].sort((a, b) => a.project.localeCompare(b.project) || a.ref.localeCompare(b.ref, undefined, { numeric: true }))
})

const dayTotals = computed(() => days.value.map((_, i) => rows.value.reduce((total, row) => total + row.minutes[i]!, 0)))
const weekTotal = computed(() => dayTotals.value.reduce((total, minutes) => total + minutes, 0))
const hours = (minutes: number) => minutes ? duration(minutes) : null

const columns = computed<TableColumn<Row>[]>(() => [
  { accessorKey: 'project', header: t('time.week.project'), footer: t('time.week.total') },
  { id: 'task', header: t('time.week.task'), cell: ({ row }) => `${row.original.ref} ${row.original.title}` },
  ...days.value.map((day, i): TableColumn<Row> => ({
    id: day,
    header: d(new Date(`${day}T00:00:00`), { weekday: 'short', day: 'numeric' }),
    cell: ({ row }) => hours(row.original.minutes[i]!),
    footer: () => h('div', { class: 'text-end normal-case' }, hours(dayTotals.value[i]!) ?? ''),
    meta: { class: { th: 'text-end', td: 'text-end' } }
  })),
  {
    accessorKey: 'total',
    header: t('time.week.total'),
    cell: ({ row }) => duration(row.original.total),
    footer: () => h('div', { class: 'text-end font-medium normal-case' }, duration(weekTotal.value)),
    meta: { class: { th: 'text-end', td: 'text-end font-medium' } }
  }
])

const exportFilter = reactive({ userId: 'me', projectId: 'all', from: '', to: '' })
watch([start, end], () => Object.assign(exportFilter, { from: start.value, to: end.value }), { immediate: true })
const personItems = computed(() => [
  { label: t('time.export.me'), value: 'me' },
  { label: t('time.export.everyone'), value: 'all' },
  ...members.value.filter(member => member.userId !== user.value?.id).map(member => ({ label: member.name, value: member.userId }))
])
const projectItems = computed(() => [
  { label: t('time.export.allProjects'), value: 'all' },
  ...projects.value.map(project => ({ label: project.name, value: project.id }))
])
const exportLink = computed(() => timeUrl({
  userId: exportFilter.userId === 'me' ? user.value?.id : exportFilter.userId === 'all' ? undefined : exportFilter.userId,
  projectId: exportFilter.projectId === 'all' ? undefined : exportFilter.projectId,
  from: exportFilter.from || undefined,
  to: exportFilter.to || undefined
}))
</script>

<template>
  <UDashboardPanel id="time">
    <template #header>
      <UDashboardNavbar :title="t('time.week.title')" :ui="{ title: 'font-display text-xl' }">
        <template #leading>
          <UDashboardSidebarCollapse />
          <PageIcon icon="i-lucide-timer" color="success" />
        </template>
        <template #right>
          <NotificationsButton />
        </template>
      </UDashboardNavbar>

      <UDashboardToolbar>
        <template #left>
          <UButton
            icon="i-lucide-chevron-left"
            color="neutral"
            variant="ghost"
            :aria-label="t('time.week.previous')"
            @click="goTo(localDay(-7, new Date(`${start}T00:00:00`)))"
          />
          <span class="text-sm font-medium">{{ t('time.week.of', { from: d(new Date(`${start}T00:00:00`), { day: 'numeric', month: 'short' }), to: d(new Date(`${end}T00:00:00`), { day: 'numeric', month: 'short', year: 'numeric' }) }) }}</span>
          <UButton
            icon="i-lucide-chevron-right"
            color="neutral"
            variant="ghost"
            :aria-label="t('time.week.next')"
            @click="goTo(localDay(7, new Date(`${start}T00:00:00`)))"
          />
          <UButton
            :label="t('time.week.current')"
            color="neutral"
            variant="outline"
            size="sm"
            @click="goTo(weekStart(localDay()))"
          />
        </template>
        <template #right>
          <UPopover>
            <UButton
              :label="t('time.export.title')"
              icon="i-lucide-download"
              color="neutral"
              variant="outline"
              size="sm"
            />
            <template #content>
              <div class="w-72 space-y-3 p-4">
                <UFormField :label="t('time.export.person')">
                  <USelect v-model="exportFilter.userId" :items="personItems" class="w-full" />
                </UFormField>
                <UFormField :label="t('time.week.project')">
                  <USelect v-model="exportFilter.projectId" :items="projectItems" class="w-full" />
                </UFormField>
                <div class="flex gap-2">
                  <UFormField :label="t('time.export.from')" class="flex-1">
                    <UInput v-model="exportFilter.from" type="date" class="w-full" />
                  </UFormField>
                  <UFormField :label="t('time.export.to')" class="flex-1">
                    <UInput v-model="exportFilter.to" type="date" class="w-full" />
                  </UFormField>
                </div>
                <UButton
                  label="Excel"
                  icon="i-lucide-file-spreadsheet"
                  :to="exportLink"
                  external
                  download
                  block
                />
              </div>
            </template>
          </UPopover>
        </template>
      </UDashboardToolbar>
    </template>

    <template #body>
      <UEmpty
        v-if="!rows.length"
        icon="i-lucide-timer"
        :title="t('time.week.empty')"
        :description="t('time.week.emptyHint')"
      />
      <UTable
        v-else
        :data="rows"
        :columns="columns"
        class="cursor-pointer"
        @select="(_, row) => navigateTo(taskPath(row.original.ref))"
      />
    </template>
  </UDashboardPanel>
</template>
