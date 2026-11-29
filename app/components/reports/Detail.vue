<script setup lang="ts">
import { reportSections, reportWeathers, type ReportLine, type ReportWeather } from '#shared/schemas/status-reports'

const props = defineProps<{ reportId: string | undefined, editable: boolean }>()
const emit = defineEmits<{ close: [] }>()

const { t, d, locale } = useI18n()
const toast = useToast()
const { run } = useToastAction()
const { members } = useMembers()
const { projects } = useProjects()
const { report, update, publish, remove, exportUrl, send } = useStatusReport(() => props.reportId)

const draft = computed(() => !!report.value && !report.value.publishedAt && props.editable)
const comment = ref('')
watch(() => report.value?.comment, (value) => {
  comment.value = value ?? ''
}, { immediate: true })

const title = computed(() => report.value ? reportPeriod(report.value, locale.value) : '')
const sections = computed(() => {
  const content = report.value?.content
  return content ? reportSections.map(key => ({ key, lines: content[key] as (ReportLine & { blockedBy?: string[], fromIntake?: boolean })[] })).filter(section => section.lines.length) : []
})
const excluded = computed(() => new Set(report.value?.excludedTaskIds ?? []))

function setPeriod(field: 'periodStart' | 'periodEnd', value: string) {
  if (value && value !== report.value?.[field]) {
    run(() => update({ [field]: value }))
  }
}

function setWeather(weather: ReportWeather) {
  run(() => update({ weather }))
}

function toggle(taskId: string) {
  const ids = excluded.value.has(taskId) ? [...excluded.value].filter(id => id !== taskId) : [...excluded.value, taskId]
  run(() => update({ excludedTaskIds: ids }))
}

async function onRemove() {
  if (await run(remove, t('reports.deleted'))) {
    emit('close')
  }
}

const sendOpen = ref(false)
const recipients = ref({ userIds: [] as string[], emails: [] as string[] })
// Sending to someone who cannot see the project is refused, so only readers are offered.
const project = computed(() => projects.value.find(item => item.id === report.value?.projectId))
const { members: projectMembers } = useProjectMembers(() => project.value?.isPrivate ? project.value.id : undefined)
const readers = computed(() => members.value.filter((member) => {
  if (member.agent) return false
  if (member.role === 'guest') return !!project.value && member.projectIds.includes(project.value.id)
  if (member.role === 'admin' || member.role === 'owner' || !project.value?.isPrivate) return true
  return projectMembers.value.some(item => item.userId === member.userId)
}))
const memberItems = computed(() => readers.value.map(member => ({ label: member.name, description: member.email, value: member.userId })))

async function onSend() {
  await run(async () => {
    const { sent } = await send(recipients.value)
    toast.add({ title: t('reports.send.sent', sent), color: 'success' })
    sendOpen.value = false
    recipients.value = { userIds: [], emails: [] }
  })
}
</script>

<template>
  <USlideover
    :open="!!reportId"
    :title="title"
    :ui="{ content: 'max-w-3xl' }"
    @update:open="value => !value && emit('close')"
  >
    <template #body>
      <div v-if="report" class="space-y-6 text-sm">
        <template v-if="draft">
          <UAlert
            :description="t('reports.draftHelp')"
            icon="i-lucide-info"
            color="neutral"
            variant="subtle"
          />
          <div class="grid grid-cols-2 gap-3">
            <UFormField :label="t('reports.periodStart')">
              <UInput
                :model-value="report.periodStart"
                type="date"
                class="w-full"
                @change="(event: Event) => setPeriod('periodStart', (event.target as HTMLInputElement).value)"
              />
            </UFormField>
            <UFormField :label="t('reports.periodEnd')">
              <UInput
                :model-value="report.periodEnd"
                type="date"
                class="w-full"
                @change="(event: Event) => setPeriod('periodEnd', (event.target as HTMLInputElement).value)"
              />
            </UFormField>
          </div>
          <UFormField
            :label="t('reports.weather.title')"
            :help="report.suggestedWeather && report.suggestedWeather !== report.weather ? t('reports.weather.suggested', { weather: `${weatherMeta[report.suggestedWeather].emoji} ${t(`reports.weather.${report.suggestedWeather}`)}` }) : undefined"
          >
            <div class="flex flex-wrap gap-2">
              <UButton
                v-for="weather in reportWeathers"
                :key="weather"
                :label="`${weatherMeta[weather].emoji} ${t(`reports.weather.${weather}`)}`"
                :color="report.weather === weather ? weatherMeta[weather].color : 'neutral'"
                :variant="report.weather === weather ? 'soft' : 'outline'"
                @click="setWeather(weather)"
              />
            </div>
          </UFormField>
          <section class="space-y-2">
            <h3 class="font-medium text-highlighted">
              {{ t('reports.comment.title') }}
            </h3>
            <TasksEditor v-model="comment" :placeholder="t('reports.comment.placeholder')" />
            <div class="flex justify-end">
              <UButton
                :label="t('reports.comment.save')"
                color="neutral"
                variant="outline"
                :disabled="comment === report.comment"
                @click="run(() => update({ comment }), t('reports.comment.saved'))"
              />
            </div>
          </section>
        </template>
        <template v-else>
          <div class="flex flex-wrap items-center gap-3 text-muted">
            <ReportsWeatherBadge :weather="report.weather" />
            <span v-if="report.publishedAt">{{ t('reports.publishedOn', { date: d(new Date(report.publishedAt), { dateStyle: 'medium' }) }) }}</span>
          </div>
          <section class="space-y-1">
            <h3 class="font-medium text-highlighted">
              {{ t('reports.comment.title') }}
            </h3>
            <TasksMarkdown v-if="report.comment.trim()" :value="report.comment" />
            <p v-else class="text-muted">
              {{ t('reports.comment.empty') }}
            </p>
          </section>
        </template>

        <p v-if="!sections.length && !report.content.plans.length" class="text-muted">
          {{ t('reports.nothing') }}
        </p>
        <section v-for="section in sections" :key="section.key" class="space-y-1">
          <h3 class="font-medium text-highlighted">
            {{ t(`reports.sections.${section.key}`) }} · {{ section.lines.length }}
          </h3>
          <ul class="divide-y divide-default">
            <li
              v-for="line in section.lines"
              :key="line.taskId"
              class="flex items-center gap-3 py-2"
              :class="{ 'opacity-50 line-through': draft && excluded.has(line.taskId) }"
            >
              <ULink :to="taskPath(line.ref)" class="text-muted shrink-0">
                {{ line.ref }}
              </ULink>
              <span class="flex-1 min-w-0 truncate text-highlighted">{{ line.title }}</span>
              <span v-if="line.blockedBy" class="text-muted shrink-0">{{ t('reports.blockedBy', { refs: line.blockedBy.join(', ') }) }}</span>
              <UBadge
                v-if="line.fromIntake"
                :label="t('reports.fromIntake')"
                icon="i-lucide-inbox"
                color="neutral"
                variant="subtle"
                size="sm"
              />
              <TasksAssignee v-if="line.assignee" :name="line.assignee" compact />
              <TasksDueDate v-if="line.dueDate" :date="line.dueDate" :done="section.key === 'done'" />
              <UButton
                v-if="draft"
                :icon="excluded.has(line.taskId) ? 'i-lucide-undo-2' : 'i-lucide-eye-off'"
                :aria-label="excluded.has(line.taskId) ? t('reports.putBack') : t('reports.leaveOut')"
                :title="excluded.has(line.taskId) ? t('reports.putBack') : t('reports.leaveOut')"
                color="neutral"
                variant="ghost"
                size="xs"
                @click="toggle(line.taskId)"
              />
            </li>
          </ul>
        </section>
        <section v-if="report.content.plans.length" class="space-y-1">
          <h3 class="font-medium text-highlighted">
            {{ t('reports.sections.plans') }}
          </h3>
          <ul class="divide-y divide-default">
            <li v-for="plan in report.content.plans" :key="`${plan.kind}-${plan.name}`" class="flex items-center gap-3 py-2">
              <UIcon :name="roadmapKindMeta[plan.kind].icon" :class="roadmapKindMeta[plan.kind].iconClass" class="size-4 shrink-0" />
              <span class="flex-1 min-w-0 truncate text-highlighted">{{ plan.name }}</span>
              <UBadge
                v-if="plan.health"
                :label="t(`planning.health.${plan.health}`)"
                :icon="healthMeta[plan.health].icon"
                :color="healthMeta[plan.health].color"
                variant="soft"
                class="rounded-full"
              />
              <UProgress
                :model-value="plan.done"
                :max="plan.total || 1"
                size="sm"
                class="w-24"
              />
              <span class="text-muted w-12 text-end">{{ plan.done }}/{{ plan.total }}</span>
            </li>
          </ul>
        </section>
      </div>
    </template>
    <template v-if="report" #footer>
      <div class="flex w-full flex-wrap justify-between gap-2">
        <div class="flex flex-wrap gap-2">
          <UButton
            v-if="draft"
            :label="t('reports.publish')"
            icon="i-lucide-send-horizontal"
            @click="run(publish, t('reports.published'))"
          />
          <template v-else>
            <UButton
              :label="t('reports.exportMarkdown')"
              icon="i-lucide-download"
              color="neutral"
              variant="outline"
              :to="exportUrl('markdown')"
              external
              download
            />
            <UButton
              :label="t('reports.print')"
              icon="i-lucide-printer"
              color="neutral"
              variant="outline"
              :to="exportUrl('html')"
              external
              target="_blank"
            />
            <UButton
              v-if="editable"
              :label="t('reports.send.button')"
              icon="i-lucide-mail"
              color="neutral"
              variant="outline"
              @click="sendOpen = true"
            />
          </template>
        </div>
        <UButton
          v-if="editable"
          :label="t('common.delete')"
          icon="i-lucide-trash"
          color="error"
          variant="ghost"
          @click="onRemove"
        />
      </div>
    </template>
  </USlideover>

  <UModal v-model:open="sendOpen" :title="t('reports.send.title')">
    <template #body>
      <form class="space-y-4" @submit.prevent="onSend">
        <UFormField :label="t('reports.send.members')">
          <USelectMenu
            v-model="recipients.userIds"
            :items="memberItems"
            value-key="value"
            multiple
            icon="i-lucide-users"
            class="w-full"
          />
        </UFormField>
        <UFormField :label="t('reports.send.emails')" :help="t('reports.send.emailsHelp')">
          <UInputTags v-model="recipients.emails" class="w-full" />
        </UFormField>
        <UButton
          type="submit"
          :label="t('reports.send.submit')"
          icon="i-lucide-send"
          :disabled="!recipients.userIds.length && !recipients.emails.length"
        />
      </form>
    </template>
  </UModal>
</template>
