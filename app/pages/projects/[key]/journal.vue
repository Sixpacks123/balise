<script setup lang="ts">
defineOptions({ inheritAttrs: false })

const props = defineProps<{ project: ProjectItem }>()

const { t, d } = useI18n()
const route = useRoute()
const router = useRouter()

const today = localDay()
const date = computed({
  get: () => typeof route.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(route.query.date) ? route.query.date : today,
  set: value => router.replace({ query: { ...route.query, date: value === today ? undefined : value } })
})
const { journal, status } = useTeamJournal(() => props.project.id, date)
</script>

<template>
  <div class="max-w-4xl space-y-4">
    <div class="flex items-center gap-1">
      <UButton
        icon="i-lucide-chevron-left"
        color="neutral"
        variant="ghost"
        :aria-label="t('journal.previous')"
        @click="date = addDays(date, -1)"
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
        @click="date = addDays(date, 1)"
      />
      <span class="ms-2 font-medium text-highlighted first-letter:uppercase">
        {{ d(new Date(`${date}T00:00:00`), { weekday: 'long', day: 'numeric', month: 'long' }) }}
      </span>
    </div>

    <UEmpty
      v-if="!journal?.members.length"
      :icon="status === 'pending' ? 'i-lucide-loader' : 'i-lucide-users'"
      :title="t('journal.team.empty')"
      :description="t('journal.team.description')"
    />
    <section v-for="member in journal?.members" :key="member.userId" class="space-y-2">
      <p class="flex items-center gap-2 font-medium text-highlighted">
        <UAvatar :alt="member.name" size="xs" />
        {{ member.name }}
      </p>
      <JournalWork :work="member" class="ps-8" />
    </section>
  </div>
</template>
