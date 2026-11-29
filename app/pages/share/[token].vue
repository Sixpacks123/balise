<script setup lang="ts">
definePageMeta({ layout: false })

const route = useRoute()
const { t, d } = useI18n()
const { share, error, status, wrongPassword, unlock } = usePublicShare(String(route.params.token))

useSeoMeta({ title: () => share.value?.projectName ?? t('publicShare.title'), robots: 'noindex, nofollow' })

const needsPassword = computed(() => error.value?.statusCode === 401)
const password = ref('')

function dateLabel(date: string | null) {
  return date ? d(new Date(`${date}T00:00:00`), { day: 'numeric', month: 'short', year: 'numeric' }) : t('planning.noTargetDate')
}
</script>

<template>
  <div class="mx-auto max-w-3xl space-y-6 p-4 sm:py-12">
    <UPageCard v-if="needsPassword" class="mx-auto max-w-md">
      <form class="space-y-4" @submit.prevent="unlock(password)">
        <UFormField
          :label="t('publicShare.password')"
          :description="t('publicShare.passwordHelp')"
          :error="wrongPassword ? t('publicShare.wrongPassword') : undefined"
        >
          <UInput
            v-model="password"
            type="password"
            autocomplete="current-password"
            autofocus
            class="w-full"
          />
        </UFormField>
        <UButton
          type="submit"
          :label="t('publicShare.open')"
          :loading="status === 'pending'"
          :disabled="!password"
          block
        />
      </form>
    </UPageCard>

    <UAlert
      v-else-if="error"
      color="error"
      variant="subtle"
      class="mx-auto max-w-md"
      :title="error.statusCode === 410 ? t('publicShare.expired') : t('publicShare.unavailable')"
      :description="t('publicShare.unavailableDescription')"
    />

    <template v-else-if="share">
      <div class="space-y-1">
        <p class="text-sm text-muted">
          {{ share.kind === 'release' ? t('publicShare.release') : t('publicShare.roadmap') }}
        </p>
        <h1 class="font-display text-2xl font-semibold text-highlighted">
          {{ share.projectName }}
        </h1>
      </div>

      <section v-if="share.milestones.length" class="space-y-3">
        <h2 class="font-display text-base font-semibold text-highlighted">
          {{ t('publicShare.milestones') }}
        </h2>
        <UPageCard v-for="milestone in share.milestones" :key="milestone.name" variant="subtle">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="min-w-0">
              <p class="font-medium text-highlighted">
                {{ milestone.name }}
              </p>
              <p class="text-sm text-muted">
                {{ dateLabel(milestone.targetDate) }}
              </p>
            </div>
            <UBadge
              v-if="milestone.closed"
              :label="t('planning.closed')"
              color="success"
              variant="soft"
            />
            <PlanningProgress :progress="milestone.progress" />
          </div>
          <ul role="list" class="space-y-1">
            <li v-for="(task, index) in milestone.tasks" :key="index" class="flex items-center gap-2 text-sm">
              <UIcon :name="statusMeta[task.status].icon" class="size-4 shrink-0" :class="statusMeta[task.status].iconClass" />
              <span class="truncate">{{ task.title }}</span>
            </li>
          </ul>
        </UPageCard>
      </section>

      <section v-if="share.releases.length" class="space-y-3">
        <h2 v-if="share.kind === 'roadmap'" class="font-display text-base font-semibold text-highlighted">
          {{ t('publicShare.releases') }}
        </h2>
        <UPageCard v-for="release in share.releases" :key="release.name" variant="subtle">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="min-w-0">
              <p class="font-medium text-highlighted">
                {{ release.name }}
              </p>
              <p class="text-sm text-muted">
                {{ release.releasedAt ? t('publicShare.releasedOn', { date: d(new Date(release.releasedAt), { day: 'numeric', month: 'short', year: 'numeric' }) }) : dateLabel(release.targetDate) }}
              </p>
            </div>
            <UBadge
              v-if="release.releasedAt"
              :label="t('planning.released')"
              color="success"
              variant="soft"
            />
            <PlanningProgress :progress="release.progress" />
          </div>
          <ul role="list" class="space-y-1">
            <li v-for="(task, index) in release.tasks" :key="index" class="flex items-center gap-2 text-sm">
              <UIcon :name="statusMeta[task.status].icon" class="size-4 shrink-0" :class="statusMeta[task.status].iconClass" />
              <span class="truncate">{{ task.title }}</span>
            </li>
          </ul>
          <TasksMarkdown v-if="release.notes" :value="release.notes" />
        </UPageCard>
      </section>

      <UEmpty
        v-if="!share.milestones.length && !share.releases.length"
        icon="i-lucide-milestone"
        :title="t('publicShare.empty')"
      />
    </template>
  </div>
</template>
