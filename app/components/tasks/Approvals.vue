<script setup lang="ts">
import { approvalModes, type ApprovalMode, type ApprovalStatus } from '#shared/schemas/approvals'

const props = defineProps<{ task: TaskItem }>()
const emit = defineEmits<{ override: [] }>()

const { t, d } = useI18n()
const { run } = useToastAction()
const { user } = useUserSession()
const { canEdit, canManage } = usePermissions()
const { members } = useMembers()
const { approvals, request, decide, cancel } = useApprovals(() => props.task.id)

const statusColors: Record<ApprovalStatus, 'warning' | 'success' | 'error' | 'neutral'> = { pending: 'warning', approved: 'success', rejected: 'error', canceled: 'neutral', outdated: 'neutral' }

const latest = computed(() => approvals.value[0])
const earlier = computed(() => approvals.value.slice(1))
const pending = computed(() => latest.value?.status === 'pending')
const myTurn = computed(() => pending.value && latest.value!.reviewers.some(reviewer => reviewer.userId === user.value?.id && !reviewer.decision))
const canCancel = computed(() => pending.value && (latest.value!.requestedById === user.value?.id || canManage.value))
const canOverride = computed(() => canManage.value && props.task.status !== 'done' && (props.task.approval === 'pending' || props.task.approval === 'rejected'))

const reviewerItems = computed(() => members.value
  .filter(member => !member.agent && member.userId !== user.value?.id && (member.role !== 'guest' || member.projectIds.includes(props.task.projectId)))
  .map(member => ({ label: member.name, description: member.email, value: member.userId })))
const modeItems = computed(() => approvalModes.map(value => ({ label: t(`approvals.mode.${value}`), value })))

const requestOpen = ref(false)
const form = ref({ reviewerIds: [] as string[], message: '', mode: 'all' as ApprovalMode, restartOnChange: false })

async function onRequest() {
  if (await run(() => request(form.value), t('approvals.requested'))) {
    requestOpen.value = false
    form.value = { reviewerIds: [], message: '', mode: 'all', restartOnChange: false }
  }
}

const rejecting = ref(false)
const reason = ref('')

async function onReject() {
  if (await run(() => decide(latest.value!.id, { decision: 'rejected', comment: reason.value }))) {
    rejecting.value = false
    reason.value = ''
  }
}

function when(date: string) {
  return d(new Date(date), { dateStyle: 'medium', timeStyle: 'short' })
}
</script>

<template>
  <section class="space-y-3">
    <div class="flex items-center justify-between gap-2">
      <h2 class="text-sm font-medium text-highlighted">
        {{ t('approvals.title') }}
      </h2>
      <UButton
        v-if="canEdit && !pending"
        :label="t('approvals.request')"
        icon="i-lucide-stamp"
        size="sm"
        color="neutral"
        variant="outline"
        @click="requestOpen = true"
      />
    </div>
    <p v-if="!latest" class="text-sm text-muted">
      {{ t('approvals.none') }}
    </p>

    <UCard v-if="latest" variant="subtle" :ui="{ body: 'space-y-3 text-sm' }">
      <div class="flex flex-wrap items-center gap-2">
        <UBadge
          :label="t(`approvals.status.${latest.status}`)"
          :color="statusColors[latest.status]"
          variant="soft"
          class="rounded-full"
        />
        <span class="text-muted">
          {{ t('approvals.requestedBy', { name: latest.requesterName ?? t('activity.formerUser'), date: when(latest.createdAt) }) }} · {{ t(`approvals.mode.${latest.mode}`) }}
        </span>
      </div>
      <p v-if="latest.message" class="whitespace-pre-line">
        {{ latest.message }}
      </p>
      <ul class="divide-y divide-default">
        <li v-for="reviewer in latest.reviewers" :key="reviewer.userId" class="py-2 space-y-1">
          <div class="flex items-center gap-2">
            <TasksAssignee :name="reviewer.name" class="flex-1" />
            <UBadge
              v-if="reviewer.decision"
              :label="t(`approvals.decision.${reviewer.decision}`)"
              :icon="reviewer.decision === 'approved' ? 'i-lucide-check' : 'i-lucide-x'"
              :color="reviewer.decision === 'approved' ? 'success' : 'error'"
              variant="subtle"
              size="sm"
            />
            <span v-else class="text-muted">{{ t('approvals.waiting') }}</span>
          </div>
          <p v-if="reviewer.decidedAt" class="text-muted text-xs">
            {{ when(reviewer.decidedAt) }}<template v-if="reviewer.comment">
              · {{ reviewer.comment }}
            </template>
          </p>
        </li>
      </ul>

      <form v-if="myTurn && rejecting" class="space-y-2" @submit.prevent="onReject">
        <UTextarea
          v-model="reason"
          :placeholder="t('approvals.reasonPlaceholder')"
          :rows="2"
          autoresize
          autofocus
          class="w-full"
        />
        <div class="flex gap-2">
          <UButton
            type="submit"
            :label="t('approvals.reject')"
            color="error"
            :disabled="!reason.trim()"
          />
          <UButton
            :label="t('common.cancel')"
            color="neutral"
            variant="ghost"
            @click="rejecting = false"
          />
        </div>
      </form>
      <div v-else class="flex flex-wrap gap-2">
        <template v-if="myTurn">
          <UButton
            :label="t('approvals.approve')"
            icon="i-lucide-check"
            color="success"
            @click="run(() => decide(latest!.id, { decision: 'approved', comment: '' }))"
          />
          <UButton
            :label="t('approvals.reject')"
            icon="i-lucide-x"
            color="error"
            variant="outline"
            @click="rejecting = true"
          />
        </template>
        <UButton
          v-if="canCancel"
          :label="t('approvals.cancel')"
          color="neutral"
          variant="ghost"
          @click="run(() => cancel(latest!.id))"
        />
        <UButton
          v-if="canOverride"
          :label="t('approvals.override')"
          icon="i-lucide-shield-alert"
          color="warning"
          variant="ghost"
          @click="emit('override')"
        />
      </div>
    </UCard>

    <UCollapsible v-if="earlier.length">
      <UButton
        :label="t('approvals.earlier', earlier.length)"
        icon="i-lucide-history"
        size="sm"
        color="neutral"
        variant="link"
        class="px-0"
      />
      <template #content>
        <ul class="mt-2 space-y-2 text-sm">
          <li v-for="approval in earlier" :key="approval.id" class="flex flex-wrap items-center gap-2">
            <UBadge
              :label="t(`approvals.status.${approval.status}`)"
              :color="statusColors[approval.status]"
              variant="soft"
              size="sm"
              class="rounded-full"
            />
            <span class="text-muted">{{ when(approval.createdAt) }}</span>
            <span v-for="reviewer in approval.reviewers.filter(item => item.decision)" :key="reviewer.userId" class="text-muted">
              · {{ reviewer.name }}, {{ t(`approvals.decision.${reviewer.decision}`) }}<template v-if="reviewer.comment">
                ({{ reviewer.comment }})
              </template>
            </span>
          </li>
        </ul>
      </template>
    </UCollapsible>

    <UModal v-model:open="requestOpen" :title="t('approvals.request')">
      <template #body>
        <form class="space-y-4" @submit.prevent="onRequest">
          <UFormField :label="t('approvals.reviewers')" required>
            <USelectMenu
              v-model="form.reviewerIds"
              :items="reviewerItems"
              value-key="value"
              multiple
              icon="i-lucide-users"
              class="w-full"
            />
          </UFormField>
          <UFormField :label="t('approvals.message')">
            <UTextarea
              v-model="form.message"
              :rows="3"
              autoresize
              class="w-full"
            />
          </UFormField>
          <URadioGroup v-model="form.mode" :items="modeItems" :legend="t('approvals.modeLabel')" />
          <UCheckbox v-model="form.restartOnChange" :label="t('approvals.restartOnChange')" :description="t('approvals.restartOnChangeHelp')" />
          <UButton type="submit" :label="t('approvals.send')" :disabled="!form.reviewerIds.length" />
        </form>
      </template>
    </UModal>
  </section>
</template>
