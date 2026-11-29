import type { InternalApi } from 'nitropack/types'
import type { ReportLocale, UpdateStatusReportInput } from '#shared/schemas/status-reports'

export type StatusReportListItem = InternalApi['/api/workspaces/:workspaceId/status-reports']['get'][number]
export type StatusReportItem = InternalApi['/api/workspaces/:workspaceId/status-reports/:reportId']['get']

export function useStatusReports(projectId: MaybeRefOrGetter<string | undefined>) {
  const { workspaceId, base } = useWorkspaceApi()
  const { data: reports, refresh } = useFetch(() => `${base.value}/status-reports`, {
    key: computed(() => `status-reports-${workspaceId.value}-${toValue(projectId)}`),
    query: computed(() => ({ projectId: toValue(projectId) })),
    default: () => [],
    immediate: !!toValue(projectId),
    watch: [() => toValue(projectId)]
  })

  useActivityEvents((event) => {
    if (toValue(projectId) && event.entityType === 'status_report') refresh()
  })

  async function create() {
    const report = await $fetch(`${base.value}/status-reports`, { method: 'POST', body: { projectId: toValue(projectId)! } })
    await refresh()
    return report
  }

  return { reports, create }
}

export function useStatusReport(reportId: MaybeRefOrGetter<string | undefined>) {
  const { base } = useWorkspaceApi()
  const { locale } = useI18n()
  const url = computed((): `/api/workspaces/${string}/status-reports/${string}` => `${base.value}/status-reports/${toValue(reportId)}`)
  const { data: report, refresh, clear } = useFetch(() => url.value, {
    immediate: !!toValue(reportId),
    watch: false
  })
  watch(() => toValue(reportId), id => id ? refresh() : clear())

  // A draft is computed from the tasks: it follows them until published.
  useActivityEvents((event) => {
    if (toValue(reportId) && (event.entityType === 'status_report' || (event.entityType === 'task' && report.value && !report.value.publishedAt))) refresh()
  })

  async function update(input: UpdateStatusReportInput) {
    report.value = await $fetch(url.value, { method: 'PATCH', body: input })
  }

  async function publish() {
    report.value = await $fetch(`${url.value}/publish`, { method: 'POST' })
  }

  async function remove() {
    await $fetch(url.value, { method: 'DELETE' })
  }

  function exportUrl(format: 'markdown' | 'html') {
    return `${url.value}/export?${new URLSearchParams({ locale: locale.value as ReportLocale, format })}`
  }

  function send(recipients: { userIds: string[], emails: string[] }) {
    return $fetch(`${url.value}/send`, { method: 'POST', body: { ...recipients, locale: locale.value as ReportLocale } })
  }

  return { report, update, publish, remove, exportUrl, send }
}
