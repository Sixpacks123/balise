<script setup lang="ts">
const form = defineModel<MeetingForm>({ required: true })
defineProps<{ disabled?: boolean }>()

const { t } = useI18n()
const { members } = useMembers()
const memberItems = computed(() => members.value.filter(member => !member.agent).map(member => ({ label: member.name, description: member.email, value: member.userId })))
</script>

<template>
  <div class="space-y-4">
    <UFormField :label="t('meetings.fields.title')" required>
      <UInput
        v-model="form.title"
        class="w-full"
        :disabled="disabled"
        autofocus
      />
    </UFormField>
    <div class="grid grid-cols-3 gap-3">
      <UFormField :label="t('meetings.fields.startsAt')" class="col-span-2" required>
        <UInput
          v-model="form.startsAt"
          type="datetime-local"
          class="w-full"
          :disabled="disabled"
        />
      </UFormField>
      <UFormField :label="t('meetings.fields.duration')">
        <UInputNumber
          v-model="form.durationMinutes"
          :min="5"
          :max="1440"
          :step="15"
          class="w-full"
          :disabled="disabled"
        />
      </UFormField>
    </div>
    <UFormField :label="t('meetings.fields.location')">
      <UInput
        v-model="form.location"
        icon="i-lucide-map-pin"
        :placeholder="t('meetings.fields.locationPlaceholder')"
        class="w-full"
        :disabled="disabled"
      />
    </UFormField>
    <UFormField :label="t('meetings.fields.participants')">
      <USelectMenu
        v-model="form.participantIds"
        :items="memberItems"
        value-key="value"
        multiple
        icon="i-lucide-users"
        class="w-full"
        :disabled="disabled"
      />
    </UFormField>
    <UFormField :label="t('meetings.fields.guests')" :help="t('meetings.fields.guestsHelp')">
      <UInputTags
        v-model="form.guests"
        class="w-full"
        :disabled="disabled"
      />
    </UFormField>
    <UFormField :label="t('meetings.fields.agenda')" :help="t('meetings.fields.agendaHelp')">
      <UTextarea
        v-model="form.agenda"
        :rows="3"
        class="w-full"
        :disabled="disabled"
      />
    </UFormField>
  </div>
</template>
