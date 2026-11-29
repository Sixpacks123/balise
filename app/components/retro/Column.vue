<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'
import type { RetroColumn } from '#shared/schemas/retros'

const props = defineProps<{ column: RetroColumn, cards: RetroCardItem[], editable: boolean, canManage: boolean, add: (text: string) => Promise<boolean> }>()
const emit = defineEmits<{
  update: [card: RetroCardItem, text: string]
  remove: [card: RetroCardItem]
  vote: [card: RetroCardItem]
  task: [card: RetroCardItem]
}>()

const { t } = useI18n()
const { user } = useUserSession()

const meta = {
  good: { icon: 'i-lucide-smile', color: 'text-success' },
  improve: { icon: 'i-lucide-wrench', color: 'text-warning' },
  action: { icon: 'i-lucide-list-checks', color: 'text-info' }
}

const text = ref('')
const editingId = ref<string>()
const draft = ref('')

async function submit() {
  if (text.value.trim() && await props.add(text.value)) {
    text.value = ''
  }
}

function save(card: RetroCardItem) {
  if (draft.value.trim()) emit('update', card, draft.value)
  editingId.value = undefined
}

function menu(card: RetroCardItem): DropdownMenuItem[] {
  const mine = card.authorId === user.value?.id
  return [
    ...(mine
      ? [{ label: t('common.edit'), icon: 'i-lucide-pencil', onSelect: () => {
          editingId.value = card.id
          draft.value = card.text ?? ''
        } }]
      : []),
    ...(mine || props.canManage ? [{ label: t('common.delete'), icon: 'i-lucide-trash', color: 'error' as const, onSelect: () => emit('remove', card) }] : [])
  ]
}

const sorted = computed(() => [...props.cards].sort((a, b) => b.votes - a.votes))
const menus = computed(() => new Map(props.cards.map(card => [card.id, menu(card)])))
</script>

<template>
  <section class="space-y-3">
    <h2 class="flex items-center gap-2 font-display text-base font-semibold text-highlighted">
      <UIcon :name="meta[column].icon" class="size-5" :class="meta[column].color" />
      {{ t(`retro.columns.${column}`) }}
      <UBadge
        :label="String(cards.length)"
        color="neutral"
        variant="soft"
        size="sm"
      />
    </h2>

    <ul role="list" class="space-y-2">
      <li v-for="card in sorted" :key="card.id" class="space-y-2 rounded-lg border border-default bg-default p-3">
        <form v-if="editingId === card.id" class="space-y-2" @submit.prevent="save(card)">
          <UTextarea
            v-model="draft"
            autoresize
            :rows="2"
            :maxlength="2000"
            class="w-full"
            autofocus
          />
          <div class="flex justify-end gap-2">
            <UButton
              :label="t('common.cancel')"
              color="neutral"
              variant="ghost"
              size="xs"
              @click="editingId = undefined"
            />
            <UButton type="submit" :label="t('common.save')" size="xs" />
          </div>
        </form>
        <p v-else-if="card.text !== null" class="whitespace-pre-line text-sm text-highlighted">
          {{ card.text }}
        </p>
        <p v-else class="flex items-center gap-1.5 text-sm text-muted">
          <UIcon name="i-lucide-eye-off" class="size-4" />
          {{ t('retro.hiddenCard') }}
        </p>

        <div class="flex items-center justify-between gap-2">
          <TasksAssignee v-if="card.authorName" :name="card.authorName" compact />
          <span v-else />
          <div class="flex items-center gap-1">
            <template v-if="card.taskRef">
              <ULink :to="taskPath(card.taskRef)" class="text-xs font-medium">
                {{ card.taskRef }}
              </ULink>
              <TasksStatusBadge v-if="card.taskStatus" :status="card.taskStatus" size="sm" />
            </template>
            <UButton
              v-else-if="column === 'action' && editable && card.text !== null && !card.hasTask"
              :label="t('retro.createTask')"
              icon="i-lucide-list-plus"
              color="neutral"
              variant="ghost"
              size="xs"
              @click="emit('task', card)"
            />
            <UButton
              :label="String(card.votes)"
              icon="i-lucide-thumbs-up"
              :color="card.voted ? 'primary' : 'neutral'"
              :variant="card.voted ? 'soft' : 'ghost'"
              size="xs"
              :disabled="!editable || card.text === null"
              :aria-label="t('retro.vote')"
              @click="emit('vote', card)"
            />
            <UDropdownMenu v-if="editable && menus.get(card.id)?.length" :items="menus.get(card.id)">
              <UButton
                icon="i-lucide-ellipsis"
                color="neutral"
                variant="ghost"
                size="xs"
                :aria-label="t('retro.cardMenu')"
              />
            </UDropdownMenu>
          </div>
        </div>
      </li>
    </ul>

    <form v-if="editable" class="space-y-2" @submit.prevent="submit">
      <UTextarea
        v-model="text"
        autoresize
        :rows="2"
        :maxlength="2000"
        :placeholder="t(`retro.placeholders.${column}`)"
        class="w-full"
        @keydown.enter.exact.prevent="submit"
      />
      <UButton
        type="submit"
        :label="t('retro.addCard')"
        icon="i-lucide-plus"
        color="neutral"
        variant="outline"
        size="sm"
        :disabled="!text.trim()"
      />
    </form>
  </section>
</template>
