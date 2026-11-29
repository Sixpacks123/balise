<script setup lang="ts">
const { t, d } = useI18n()
const route = useRoute()
const router = useRouter()
const { run, busy } = useToastAction()

useSeoMeta({ title: () => t('journal.title') })

type View = 'day' | 'week'
const today = localDay()
const date = computed({
  get: () => typeof route.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(route.query.date) ? route.query.date : today,
  set: value => router.replace({ query: { ...route.query, date: value === today ? undefined : value } })
})
const view = computed<View>({
  get: () => route.query.view === 'week' ? 'week' : 'day',
  set: value => router.replace({ query: { ...route.query, view: value === 'day' ? undefined : value } })
})
const viewItems = computed(() => (['day', 'week'] as const).map(value => ({ value, label: t(`journal.views.${value}`) })))

const period = computed(() => view.value === 'week'
  ? { from: weekStart(date.value), to: addDays(weekStart(date.value), 6) }
  : { from: date.value, to: date.value })
const { journal, status, saveNote, read } = useJournal(period)

const format: JournalFormat = {
  t: (key, values = {}, plural) => plural === undefined ? t(key, values) : t(key, values, plural),
  day: day => d(new Date(`${day}T00:00:00`), { weekday: 'long', day: 'numeric', month: 'long' })
}
const shortDay = (day: string) => d(new Date(`${day}T00:00:00`), { day: 'numeric', month: 'short' })
const heading = computed(() => view.value === 'week'
  ? t('journal.weekOf', { from: shortDay(period.value.from), to: shortDay(period.value.to) })
  : format.day(date.value))

function move(step: number) {
  date.value = addDays(date.value, step * (view.value === 'week' ? 7 : 1))
}

function openDay(day: string) {
  router.replace({ query: { ...route.query, date: day === today ? undefined : day, view: undefined } })
}

const day = computed(() => view.value === 'day' ? journal.value?.days[0] : undefined)

function save(body: string) {
  return run(() => saveNote(date.value, body), t('journal.note.saved'))
}

function copyDaily() {
  return run(async () => {
    const { days, blocked } = await read(previousWorkday(date.value), date.value)
    await navigator.clipboard.writeText(dailyMarkdown(format, days[0]!, days.at(-1)!, blocked))
  }, t('journal.daily.copied'))
}

const exportOpen = ref(false)
const exportPeriod = reactive({ from: '', to: '' })
watch(exportOpen, (open) => {
  if (open) Object.assign(exportPeriod, period.value)
})

function download() {
  return run(async () => {
    const { days } = await read(exportPeriod.from, exportPeriod.to)
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([journalMarkdown(format, exportPeriod.from, exportPeriod.to, days)], { type: 'text/markdown' }))
    link.download = `journal-${exportPeriod.from}-${exportPeriod.to}.md`
    link.click()
    URL.revokeObjectURL(link.href)
    exportOpen.value = false
  })
}
</script>

<template>
  <UDashboardPanel id="journal">
    <template #header>
      <UDashboardNavbar :title="t('journal.title')">
        <template #leading>
          <UDashboardSidebarCollapse />
          <PageIcon icon="i-lucide-notebook-pen" color="accent" />
        </template>
        <template #right>
          <NotificationsButton />
        </template>
      </UDashboardNavbar>

      <UDashboardToolbar>
        <template #left>
          <div class="flex items-center gap-1">
            <UButton
              icon="i-lucide-chevron-left"
              color="neutral"
              variant="ghost"
              :aria-label="t('journal.previous')"
              @click="move(-1)"
            />
            <UButton
              :label="t('journal.today')"
              color="neutral"
              variant="outline"
              size="sm"
              :disabled="date === today"
              @click="date = today"
            />
            <UButton
              icon="i-lucide-chevron-right"
              color="neutral"
              variant="ghost"
              :aria-label="t('journal.next')"
              @click="move(1)"
            />
            <span class="ms-2 font-medium text-highlighted first-letter:uppercase">{{ heading }}</span>
          </div>
        </template>
        <template #right>
          <UTabs
            v-model="view"
            :items="viewItems"
            :content="false"
            size="xs"
          />
          <UButton
            v-if="view === 'day'"
            :label="t('journal.daily.copy')"
            icon="i-lucide-clipboard-copy"
            color="neutral"
            variant="outline"
            size="sm"
            :loading="busy"
            @click="copyDaily"
          />
          <UButton
            :label="t('journal.export.open')"
            icon="i-lucide-download"
            color="neutral"
            variant="outline"
            size="sm"
            @click="exportOpen = true"
          />
        </template>
      </UDashboardToolbar>
    </template>

    <template #body>
      <div class="max-w-4xl space-y-6">
        <UAlert
          v-if="journal && !journal.gitlabLinked"
          icon="i-simple-icons-gitlab"
          color="neutral"
          variant="subtle"
          :title="t('journal.notLinked')"
          :actions="[{ label: t('mergeRequests.notLinked.action'), to: '/settings/profile', color: 'neutral', variant: 'outline' }]"
        />

        <UEmpty v-if="!journal" icon="i-lucide-loader" :title="t('journal.loading')" />

        <template v-else-if="day">
          <UEmpty
            v-if="!day.projects.length"
            :icon="status === 'pending' ? 'i-lucide-loader' : 'i-lucide-notebook'"
            :title="t('journal.empty.title')"
            :description="t('journal.empty.description')"
          />
          <section v-for="project in day.projects" :key="project.id" class="space-y-2">
            <ULink :to="`/projects/${project.key}`" class="flex items-center gap-1.5 font-medium text-highlighted">
              <UIcon name="i-lucide-folder" class="size-4 text-muted" />
              {{ project.name }}
            </ULink>
            <JournalWork :work="project" />
          </section>
          <section class="space-y-2">
            <h2 class="font-medium text-highlighted">
              {{ t('journal.note.title') }}
            </h2>
            <JournalNote :note="day.note" :saving="busy" @save="save" />
          </section>
        </template>

        <template v-else>
          <section v-for="item in journal.days" :key="item.date" class="space-y-2">
            <ULink class="font-medium text-highlighted first-letter:uppercase" @click="openDay(item.date)">
              {{ format.day(item.date) }}
            </ULink>
            <p v-if="!item.projects.length && !item.note" class="text-sm text-muted">
              {{ t('journal.empty.title') }}
            </p>
            <div v-for="project in item.projects" :key="project.id" class="space-y-1.5 ps-4">
              <p class="text-sm text-muted">
                {{ project.name }}
              </p>
              <JournalWork :work="project" />
            </div>
            <div v-if="item.note" class="ps-4 text-sm">
              <TasksMarkdown :value="item.note" />
            </div>
          </section>
        </template>
      </div>

      <UModal v-model:open="exportOpen" :title="t('journal.export.title')" :description="t('journal.export.description')">
        <template #body>
          <div class="space-y-4">
            <div class="grid grid-cols-2 gap-3">
              <UFormField :label="t('journal.export.from')">
                <UInput v-model="exportPeriod.from" type="date" class="w-full" />
              </UFormField>
              <UFormField :label="t('journal.export.to')">
                <UInput v-model="exportPeriod.to" type="date" class="w-full" />
              </UFormField>
            </div>
            <UButton
              :label="t('journal.export.download')"
              icon="i-lucide-download"
              :loading="busy"
              :disabled="!exportPeriod.from || !exportPeriod.to"
              @click="download"
            />
          </div>
        </template>
      </UModal>
    </template>
  </UDashboardPanel>
</template>
