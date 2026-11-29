<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { intakeKinds, publicIntakeSchema, type PublicIntakeInput } from '#shared/schemas/intake'

definePageMeta({ layout: false })

const route = useRoute()
const { t } = useI18n()
const { form, error, send } = usePublicIntakeForm(String(route.params.token))

useSeoMeta({ title: () => form.value?.title ?? t('publicForm.title'), robots: 'noindex' })

const kindItems = computed(() => intakeKinds.map(value => ({ label: t(`triage.kinds.${value}`), value })))
const state = reactive<PublicIntakeInput>({ kind: 'bug', title: '', description: '', email: '', website: '' })
const sent = ref(false)
const failure = ref('')

async function onSubmit(event: FormSubmitEvent<PublicIntakeInput>) {
  failure.value = ''
  try {
    await send(event.data)
    sent.value = true
  } catch (cause) {
    failure.value = errorMessage(cause)
  }
}

function again() {
  Object.assign(state, { title: '', description: '' })
  sent.value = false
}
</script>

<template>
  <div class="flex min-h-screen items-center justify-center p-4">
    <UPageCard class="w-full max-w-lg">
      <UAlert
        v-if="error"
        color="error"
        variant="subtle"
        :title="t('publicForm.unavailable')"
        :description="t('publicForm.unavailableDescription')"
      />
      <template v-else-if="form">
        <div class="space-y-1">
          <h1 class="text-xl font-semibold text-highlighted">
            {{ form.title }}
          </h1>
          <p v-if="form.intro" class="whitespace-pre-line text-sm text-muted">
            {{ form.intro }}
          </p>
        </div>

        <div v-if="sent" class="space-y-3">
          <UAlert
            color="success"
            variant="subtle"
            icon="i-lucide-check"
            :title="t('publicForm.sent')"
            :description="state.email ? t('publicForm.sentWithEmail') : undefined"
          />
          <UButton
            :label="t('publicForm.again')"
            color="neutral"
            variant="outline"
            @click="again"
          />
        </div>

        <UForm
          v-else
          :schema="publicIntakeSchema"
          :state="state"
          class="space-y-4"
          @submit="onSubmit"
        >
          <UFormField :label="t('publicForm.kind')" name="kind">
            <URadioGroup v-model="state.kind" :items="kindItems" orientation="horizontal" />
          </UFormField>
          <UFormField :label="t('publicForm.fields.title')" name="title" required>
            <UInput v-model="state.title" class="w-full" />
          </UFormField>
          <UFormField :label="t('publicForm.fields.description')" name="description">
            <UTextarea v-model="state.description" :rows="6" class="w-full" />
          </UFormField>
          <UFormField
            :label="t('publicForm.fields.email')"
            name="email"
            :hint="t('publicForm.optional')"
            :description="t('publicForm.emailHelp')"
          >
            <UInput
              v-model="state.email"
              type="email"
              autocomplete="email"
              class="w-full"
            />
          </UFormField>
          <!-- Trap field: hidden from people and screen readers, filled by bots. -->
          <div class="absolute -left-[9999px]" aria-hidden="true">
            <label>Website <input
              v-model="state.website"
              type="text"
              name="website"
              tabindex="-1"
              autocomplete="off"
            ></label>
          </div>
          <UAlert
            v-if="failure"
            color="error"
            variant="subtle"
            :title="failure"
          />
          <UButton type="submit" :label="t('publicForm.send')" block />
        </UForm>
      </template>
    </UPageCard>
  </div>
</template>
