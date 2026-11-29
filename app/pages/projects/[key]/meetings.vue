<script setup lang="ts">
import { useNow } from '@vueuse/core'

defineOptions({ inheritAttrs: false })

const props = defineProps<{ project: ProjectItem }>()

const { t, d } = useI18n()
const { run } = useToastAction()
const route = useRoute()
const router = useRouter()
const { canEdit } = usePermissions()
const { members } = useMembers()
const { meetings, create, remove } = useMeetings(() => props.project.id)

const openId = computed({
  get: () => typeof route.query.meeting === 'string' ? route.query.meeting : undefined,
  set: id => router.replace({ query: { ...route.query, meeting: id } })
})

const now = useNow({ interval: 60_000 })
const sections = computed(() => {
  const ends = (meeting: MeetingItem) => new Date(meeting.startsAt).getTime() + meeting.durationMinutes * 60_000
  return [
    { key: 'upcoming', title: t('meetings.upcoming'), meetings: meetings.value.filter(meeting => ends(meeting) >= now.value.getTime()).reverse() },
    { key: 'past', title: t('meetings.past'), meetings: meetings.value.filter(meeting => ends(meeting) < now.value.getTime()) }
  ]
})

function participantNames(meeting: MeetingItem) {
  return [...members.value.filter(member => meeting.participantIds.includes(member.userId)).map(member => member.name), ...meeting.guests]
}

const createOpen = ref(false)
const form = ref(meetingForm())

function openCreate() {
  form.value = meetingForm()
  createOpen.value = true
}

async function onCreate() {
  await run(async () => {
    const meeting = await create(meetingBody(form.value))
    createOpen.value = false
    openId.value = meeting.id
  })
}

async function onRemove(id: string) {
  if (await run(() => remove(id))) {
    openId.value = undefined
  }
}
</script>

<template>
  <div class="space-y-6">
    <UEmpty
      v-if="!meetings.length"
      icon="i-lucide-users-round"
      :title="t('meetings.empty')"
      :description="t('meetings.emptyHelp')"
      :actions="canEdit ? [{ label: t('meetings.new'), icon: 'i-lucide-plus', onClick: openCreate }] : undefined"
    />
    <template v-else>
      <div class="flex justify-end">
        <UButton
          v-if="canEdit"
          :label="t('meetings.new')"
          icon="i-lucide-plus"
          color="neutral"
          variant="outline"
          @click="openCreate"
        />
      </div>
      <section v-for="section in sections.filter(item => item.meetings.length)" :key="section.key" class="space-y-2">
        <h2 class="font-display text-base font-semibold text-highlighted">
          {{ section.title }}
        </h2>
        <UPageCard variant="subtle" :ui="{ container: 'p-0 sm:p-0 gap-y-0', wrapper: 'items-stretch' }">
          <ul class="divide-y divide-default">
            <li v-for="meeting in section.meetings" :key="meeting.id">
              <button type="button" class="w-full flex items-center gap-4 px-4 py-3 text-start hover:bg-elevated/50" @click="openId = meeting.id">
                <div class="w-28 shrink-0 text-sm">
                  <p class="text-highlighted font-medium capitalize">
                    {{ d(new Date(meeting.startsAt), { weekday: 'short', day: 'numeric', month: 'short' }) }}
                  </p>
                  <p class="text-muted">
                    {{ d(new Date(meeting.startsAt), { hour: '2-digit', minute: '2-digit' }) }}
                  </p>
                </div>
                <div class="flex-1 min-w-0 text-sm">
                  <p class="text-highlighted font-medium truncate">
                    {{ meeting.title }}
                  </p>
                  <p class="text-muted truncate">
                    {{ participantNames(meeting).join(', ') || t('meetings.noParticipant') }}
                  </p>
                </div>
                <UBadge
                  v-if="meeting.notes.trim()"
                  :label="t('meetings.hasNotes')"
                  icon="i-lucide-notebook-pen"
                  color="success"
                  variant="soft"
                  class="rounded-full shrink-0"
                />
              </button>
            </li>
          </ul>
        </UPageCard>
      </section>
    </template>

    <UModal v-model:open="createOpen" :title="t('meetings.new')">
      <template #body>
        <form class="space-y-4" @submit.prevent="onCreate">
          <MeetingsFields v-model="form" />
          <UButton type="submit" :label="t('common.create')" :disabled="!form.title.trim() || !form.startsAt" />
        </form>
      </template>
    </UModal>

    <MeetingsDetail
      :meeting-id="openId"
      :editable="canEdit"
      @close="openId = undefined"
      @remove="onRemove"
    />
  </div>
</template>
