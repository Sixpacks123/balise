<script setup lang="ts">
import { calendarContents, calendarLocales, type CalendarContent, type CalendarLocale } from '#shared/schemas/calendar'

const { current } = useWorkspaces()
const { feeds, create, update, remove } = useCalendarFeeds()
const { projects } = useProjects()
const toast = useToast()
const { t, locale } = useI18n()

const personal = computed(() => feeds.value.find(feed => !feed.projectId))
const projectFeeds = computed(() => feeds.value.filter(feed => feed.projectId).map(feed => ({ ...feed, project: projects.value.find(p => p.id === feed.projectId) })))
const contentItems = computed(() => calendarContents.map(value => ({ value, label: t(`settings.calendar.contents.${value}`) })))
const localeItems = calendarLocales.map(value => ({ value, label: value === 'fr' ? 'Français' : 'English' }))
const projectItems = computed(() => projects.value.filter(p => !feeds.value.some(feed => feed.projectId === p.id)).map(p => ({ label: `${p.key} · ${p.name}`, value: p.id })))

const include = ref<CalendarContent[]>([...calendarContents])
const feedLocale = ref<CalendarLocale>(locale.value === 'fr' ? 'fr' : 'en')
watch(personal, (feed) => {
  if (feed) {
    include.value = [...feed.include]
    feedLocale.value = feed.locale
  }
}, { immediate: true })

const projectId = ref<string>()
const created = ref<{ url: string, label: string }>()
const webcal = computed(() => created.value?.url.replace(/^https?:/, 'webcal:'))

async function run(action: () => Promise<unknown>) {
  try {
    await action()
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}

function newUrl(input: { projectId?: string | null }, label: string) {
  return run(async () => {
    const feed = await create({ ...input, include: include.value, locale: feedLocale.value })
    created.value = { url: feed.url, label }
    projectId.value = undefined
  })
}

function saveOptions() {
  if (personal.value && include.value.length) {
    run(() => update(personal.value!.id, { include: include.value, locale: feedLocale.value }))
  }
}

function lastUsed(date: string | Date | null) {
  return date ? t('settings.calendar.lastUsed', { date: new Date(date).toLocaleString(locale.value) }) : t('settings.calendar.neverUsed')
}
</script>

<template>
  <div v-if="current" class="space-y-6">
    <UPageCard
      :title="t('settings.nav.calendar')"
      :description="t('settings.calendar.description')"
      variant="naked"
    />

    <UAlert
      v-if="created"
      color="success"
      variant="subtle"
      :title="t('settings.calendar.copy', { name: created.label })"
      :close="true"
      @update:open="created = undefined"
    >
      <template #description>
        <p class="font-mono break-all">
          {{ created.url }}
        </p>
        <UButton
          :label="t('settings.calendar.subscribe')"
          :to="webcal"
          external
          icon="i-lucide-calendar-plus"
          color="neutral"
          variant="outline"
          size="sm"
          class="mt-2"
        />
      </template>
    </UAlert>

    <UPageCard :title="t('settings.calendar.mine')" :description="personal ? lastUsed(personal.lastUsedAt) : t('settings.calendar.mineHelp')" variant="subtle">
      <UFormField :label="t('settings.calendar.content')">
        <UCheckboxGroup
          v-model="include"
          :items="contentItems"
          orientation="horizontal"
          @update:model-value="saveOptions"
        />
      </UFormField>
      <UFormField :label="t('settings.calendar.language')">
        <USelect
          v-model="feedLocale"
          :items="localeItems"
          class="w-40"
          @update:model-value="saveOptions"
        />
      </UFormField>
      <div class="flex gap-2">
        <UButton
          :label="personal ? t('settings.calendar.regenerate') : t('settings.calendar.create')"
          :disabled="!include.length"
          color="neutral"
          @click="newUrl({ projectId: null }, t('settings.calendar.mine'))"
        />
        <UButton
          v-if="personal"
          :label="t('common.delete')"
          color="error"
          variant="ghost"
          @click="run(() => remove(personal!.id))"
        />
      </div>
    </UPageCard>

    <UPageCard :title="t('settings.calendar.projects')" :description="t('settings.calendar.projectsHelp')" variant="subtle">
      <div class="flex flex-wrap gap-2">
        <USelect
          v-model="projectId"
          :items="projectItems"
          :placeholder="t('settings.calendar.pickProject')"
          class="w-64"
        />
        <UButton
          :label="t('settings.calendar.create')"
          :disabled="!projectId"
          color="neutral"
          @click="newUrl({ projectId }, projectItems.find(item => item.value === projectId)?.label ?? '')"
        />
      </div>
      <ul v-if="projectFeeds.length" role="list" class="divide-y divide-default">
        <li v-for="feed in projectFeeds" :key="feed.id" class="flex items-center justify-between gap-3 py-3">
          <div class="text-sm min-w-0">
            <p class="text-highlighted font-medium truncate">
              {{ feed.project ? `${feed.project.key} · ${feed.project.name}` : feed.projectId }}
            </p>
            <p class="text-muted">
              {{ lastUsed(feed.lastUsedAt) }}
            </p>
          </div>
          <div class="flex gap-1">
            <UButton
              :label="t('settings.calendar.regenerate')"
              color="neutral"
              variant="ghost"
              @click="newUrl({ projectId: feed.projectId }, feed.project?.name ?? '')"
            />
            <UButton
              :label="t('common.delete')"
              color="error"
              variant="ghost"
              @click="run(() => remove(feed.id))"
            />
          </div>
        </li>
      </ul>
    </UPageCard>
  </div>
</template>
