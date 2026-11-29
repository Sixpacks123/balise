<script setup lang="ts">
defineOptions({ inheritAttrs: false })

const props = defineProps<{ project: ProjectItem }>()

const { t, d } = useI18n()
const { run } = useToastAction()
const route = useRoute()
const router = useRouter()
const { canManage } = usePermissions()
const { reports, create } = useStatusReports(() => props.project.id)

const openId = computed({
  get: () => typeof route.query.report === 'string' ? route.query.report : undefined,
  set: id => router.replace({ query: { ...route.query, report: id } })
})

function period(report: StatusReportListItem) {
  return `${day(report.periodStart)} – ${day(report.periodEnd)}`
}

function day(value: string) {
  return d(new Date(`${value}T00:00:00`), { day: 'numeric', month: 'short', year: 'numeric' })
}

async function onCreate() {
  await run(async () => {
    openId.value = (await create()).id
  })
}
</script>

<template>
  <div class="space-y-6">
    <UEmpty
      v-if="!reports.length"
      icon="i-lucide-clipboard-list"
      :title="t('reports.empty')"
      :description="canManage ? t('reports.emptyHelp') : t('reports.emptyReader')"
      :actions="canManage ? [{ label: t('reports.new'), icon: 'i-lucide-plus', onClick: onCreate }] : undefined"
    />
    <template v-else>
      <div v-if="canManage" class="flex justify-end">
        <UButton
          :label="t('reports.new')"
          icon="i-lucide-plus"
          color="neutral"
          variant="outline"
          @click="onCreate"
        />
      </div>
      <UPageCard variant="subtle" :ui="{ container: 'p-0 sm:p-0 gap-y-0', wrapper: 'items-stretch' }">
        <ul class="divide-y divide-default">
          <li v-for="report in reports" :key="report.id">
            <button type="button" class="w-full flex items-center gap-4 px-4 py-3 text-start hover:bg-elevated/50" @click="openId = report.id">
              <span class="text-2xl leading-none" aria-hidden="true">{{ weatherMeta[report.weather].emoji }}</span>
              <div class="flex-1 min-w-0 text-sm">
                <p class="text-highlighted font-medium truncate">
                  {{ period(report) }}
                </p>
                <p class="text-muted">
                  {{ report.publishedAt ? t('reports.publishedOn', { date: d(new Date(report.publishedAt), { dateStyle: 'medium' }) }) : t('reports.draft') }}
                </p>
              </div>
              <UBadge
                v-if="!report.publishedAt"
                :label="t('reports.draft')"
                color="neutral"
                variant="outline"
                class="rounded-full shrink-0"
              />
              <ReportsWeatherBadge v-else :weather="report.weather" />
            </button>
          </li>
        </ul>
      </UPageCard>
    </template>

    <ReportsDetail :report-id="openId" :editable="canManage" @close="openId = undefined" />
  </div>
</template>
