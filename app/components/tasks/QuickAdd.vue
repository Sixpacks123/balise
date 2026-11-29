<script setup lang="ts">
import type { CreateTaskInput } from '#shared/schemas/tasks'
import { memberHandle, parseQuickTask, quickHandle, resolveQuickTask, todayIn, type QuickToken } from '#shared/quick-task'
import type { Locale } from '#shared/schemas/locales'

const props = defineProps<{
  project: ProjectItem
  members: MemberItem[]
  labels: LabelItem[]
  milestones: MilestoneItem[]
}>()
const emit = defineEmits<{ expand: [defaults: Partial<CreateTaskInput>] }>()

const { t, d, locale } = useI18n()
const toast = useToast()
const { user } = useUserSession()
const { create } = useTasks(() => props.project.id)
const { run, busy } = useToastAction()

const text = ref('')
const caret = ref(0)
const input = useTemplateRef('input')

const { members: projectMembers } = useProjectMembers(() => props.project.id)

/** As the server decides: guests need the project, a private project needs its members, admins see everything. */
const assignable = computed(() => props.members.filter(member => member.role === 'guest'
  ? member.projectIds.includes(props.project.id)
  : !props.project.isPrivate || member.role === 'owner' || member.role === 'admin' || projectMembers.value.some(other => other.userId === member.userId)))

const parsed = computed(() => parseQuickTask(text.value, todayIn(Intl.DateTimeFormat().resolvedOptions().timeZone), locale.value as Locale))
const resolved = computed(() => resolveQuickTask(parsed.value, {
  selfId: user.value?.id ?? '',
  members: assignable.value,
  labels: props.labels,
  milestones: props.milestones
}))

function tokenLabel(token: QuickToken) {
  switch (token.kind) {
    case 'assignee':
      return props.members.find(member => member.userId === resolved.value.assigneeId)?.name
    case 'label':
      return props.labels.find(label => quickHandle(label.name) === quickHandle(token.value))?.name
    case 'milestone':
      return props.milestones.find(milestone => milestone.id === resolved.value.milestoneId)?.name
    case 'priority':
      return priorityMeta[token.value].label
    case 'due':
      return d(new Date(`${token.value}T00:00:00`), { weekday: 'short', day: 'numeric', month: 'short' })
  }
}

const tokenIcons: Record<QuickToken['kind'], string> = {
  assignee: 'i-lucide-user',
  label: 'i-lucide-tag',
  milestone: 'i-lucide-milestone',
  priority: 'i-lucide-signal-high',
  due: 'i-lucide-calendar'
}

const badges = computed(() => parsed.value.tokens.map((token) => {
  const unresolved = resolved.value.unresolved.includes(token.text)
  return { token, unresolved, label: unresolved ? token.text : tokenLabel(token) ?? token.text }
}))

/** The word under the caret, when it starts a reference. */
const word = computed(() => {
  const start = text.value.slice(0, caret.value).search(/\S*$/)
  const end = caret.value + text.value.slice(caret.value).search(/\s|$/)
  const value = text.value.slice(start, end)
  return /^[@#^!]/.test(value) ? { start, end, prefix: value[0]!, query: quickHandle(value.slice(1)) } : null
})

function candidates(prefix: string) {
  switch (prefix) {
    case '@':
      return assignable.value.filter(member => !member.agent).map(member => ({ label: member.name, handle: memberHandle(member, assignable.value) }))
    case '#':
      return props.labels.map(label => ({ label: label.name, handle: quickHandle(label.name) }))
    case '^':
      return props.milestones.map(milestone => ({ label: milestone.name, handle: quickHandle(milestone.name) }))
    default:
      return (['urgent', 'high', 'medium', 'low'] as const).map((priority, index) => ({ label: priorityMeta[priority].label, handle: `p${index + 1}` }))
  }
}

const suggestions = computed(() => {
  if (!word.value) return []
  const { prefix, query } = word.value
  return candidates(prefix)
    .filter(item => item.handle !== query && (item.handle.includes(query) || quickHandle(item.label).includes(query)))
    .slice(0, 6)
})

function updateCaret() {
  caret.value = input.value?.inputRef?.selectionStart ?? text.value.length
}

function complete(handle: string) {
  const { start, end, prefix } = word.value!
  const inserted = `${prefix}${handle} `
  text.value = text.value.slice(0, start) + inserted + text.value.slice(end).trimStart()
  caret.value = start + inserted.length
  nextTick(() => {
    input.value?.inputRef?.focus()
    input.value?.inputRef?.setSelectionRange(caret.value, caret.value)
  })
}

function fields() {
  const { title, priority, due } = parsed.value
  const { assigneeId, labelIds, milestoneId } = resolved.value
  return { title, priority: priority ?? 'none', dueDate: due, assigneeId, labelIds, milestoneId }
}

async function submit() {
  const { unresolved } = resolved.value
  if (unresolved.length) {
    toast.add({ title: t('tasks.quick.unresolved', { names: unresolved.join(', ') }), color: 'error' })
    return
  }
  if (!parsed.value.title) {
    toast.add({ title: t('tasks.quick.noTitle'), color: 'error' })
    return
  }
  const created = await run(() => create({
    projectId: props.project.id,
    parentId: null,
    description: '',
    status: 'todo',
    recurrence: null,
    cycleId: null,
    releaseIds: [],
    ...fields()
  }))
  if (created) text.value = ''
}

/** The full form, with what could not be resolved kept in the title. */
function expand() {
  emit('expand', { ...fields(), title: [parsed.value.title, ...resolved.value.unresolved].join(' ').trim() })
  text.value = ''
}

function onEnter(event: KeyboardEvent) {
  if (event.shiftKey) expand()
  else submit()
}

function onTab(event: KeyboardEvent) {
  if (suggestions.value[0]) {
    event.preventDefault()
    complete(suggestions.value[0].handle)
  }
}
</script>

<template>
  <div class="space-y-1.5">
    <UInput
      ref="input"
      v-model="text"
      icon="i-lucide-plus"
      :placeholder="t('tasks.quick.placeholder')"
      :aria-label="t('tasks.quick.label')"
      :loading="busy"
      :maxlength="1000"
      class="w-full"
      @keydown.enter.prevent="onEnter"
      @keydown.tab="onTab"
      @keyup="updateCaret"
      @click="updateCaret"
      @input="updateCaret"
    />
    <div v-if="text.trim()" class="flex flex-wrap items-center gap-1.5">
      <UButton
        v-for="suggestion in suggestions"
        :key="suggestion.handle"
        :label="suggestion.label"
        size="xs"
        color="neutral"
        variant="outline"
        @mousedown.prevent
        @click="complete(suggestion.handle)"
      />
      <template v-if="!suggestions.length">
        <UBadge
          v-for="badge in badges"
          :key="badge.token.start"
          :label="badge.label"
          :icon="tokenIcons[badge.token.kind]"
          :color="badge.unresolved ? 'error' : 'primary'"
          variant="subtle"
        />
        <span class="text-xs text-muted">{{ t('tasks.quick.hint') }}</span>
      </template>
    </div>
  </div>
</template>
