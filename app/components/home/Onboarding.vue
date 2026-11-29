<script setup lang="ts">
import type { OnboardingStep } from '#shared/schemas/onboarding'

const { t, locale } = useI18n()
const { docsLink } = useDocs()
const { run, busy } = useToastAction()
const { onboarding, setHidden } = useOnboarding()
const example = useExampleProject()

const links: Record<OnboardingStep, { icon: string, to: string }> = {
  project: { icon: 'i-lucide-folder-plus', to: '/projects' },
  member: { icon: 'i-lucide-user-plus', to: '/settings/members' },
  task: { icon: 'i-lucide-list-plus', to: '/projects' },
  milestone: { icon: 'i-lucide-milestone', to: '/projects' },
  gitlab: { icon: 'i-lucide-gitlab', to: docsLink('/administration/gitlab') },
  token: { icon: 'i-lucide-key-round', to: '/settings/tokens' }
}

const done = computed(() => onboarding.value?.steps.filter(item => item.done).length ?? 0)
const visible = computed(() => onboarding.value && !onboarding.value.hidden && done.value < onboarding.value.steps.length)

async function createExample() {
  const project = await example.create(locale.value === 'fr' ? 'fr' : 'en')
  await navigateTo(`/projects/${project.key}`)
}
</script>

<template>
  <UPageCard
    v-if="onboarding && visible"
    :description="t('onboarding.description', { done, total: onboarding.steps.length })"
    variant="subtle"
    :ui="{ container: 'gap-y-3', wrapper: 'items-stretch' }"
  >
    <template #title>
      <div class="flex items-center justify-between gap-2">
        {{ t('onboarding.title') }}
        <UButton
          icon="i-lucide-x"
          size="sm"
          color="neutral"
          variant="ghost"
          :aria-label="t('onboarding.hide')"
          @click="run(() => setHidden(true))"
        />
      </div>
    </template>
    <UProgress :model-value="done" :max="onboarding.steps.length" size="sm" />
    <ul role="list" class="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
      <li v-for="{ step, done: checked } in onboarding.steps" :key="step">
        <UButton
          :label="t(`onboarding.steps.${step}`)"
          :icon="checked ? 'i-lucide-circle-check' : links[step].icon"
          :color="checked ? 'success' : 'neutral'"
          variant="ghost"
          :to="links[step].to"
          :target="step === 'gitlab' ? '_blank' : undefined"
          :class="['w-full', checked && 'line-through text-muted']"
        />
      </li>
    </ul>
    <div class="flex flex-wrap items-center gap-2 text-sm">
      <template v-if="onboarding.example">
        <UButton
          :label="t('onboarding.example.open', { key: onboarding.example.key })"
          icon="i-lucide-sparkles"
          color="neutral"
          variant="outline"
          :to="`/projects/${onboarding.example.key}`"
        />
        <UButton
          :label="t('onboarding.example.delete')"
          icon="i-lucide-trash-2"
          color="error"
          variant="ghost"
          :loading="busy"
          @click="run(() => example.remove(onboarding!.example!.id), t('onboarding.example.deleted'))"
        />
      </template>
      <template v-else>
        <UButton
          :label="t('onboarding.example.create')"
          icon="i-lucide-sparkles"
          color="neutral"
          variant="outline"
          :loading="busy"
          @click="run(createExample)"
        />
        <span class="text-muted">{{ t('onboarding.example.help') }}</span>
      </template>
    </div>
  </UPageCard>
</template>
