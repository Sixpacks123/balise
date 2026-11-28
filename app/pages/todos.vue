<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'
import type { CreateTodoInput } from '#shared/schemas/todos'

const toast = useToast()
const { t, d } = useI18n()
const { canEdit } = usePermissions()

const view = ref<'open' | 'done'>('open')
const viewItems = computed(() => [
  { label: t('todos.tabs.open'), icon: 'i-lucide-circle', value: 'open' },
  { label: t('todos.tabs.done'), icon: 'i-lucide-circle-check', value: 'done' }
])

const { todos, create, update, remove } = useTodos()
const { todos: doneTodos, update: updateDone } = useTodos(() => view.value === 'done')

const draft = reactive<CreateTodoInput>({ title: '', notes: '', dueDate: null })
const draftDue = computed({
  get: () => draft.dueDate ?? '',
  set: value => draft.dueDate = value || null
})

async function add() {
  if (!draft.title.trim()) return
  try {
    await create({ ...draft })
    Object.assign(draft, { title: '', notes: '', dueDate: null })
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}

const today = new Date().toLocaleDateString('en-CA')

const sections = computed(() => [
  { id: 'overdue', icon: 'i-lucide-alarm-clock', class: 'text-error', items: todos.value.filter(t => t.dueDate && t.dueDate < today) },
  { id: 'today', icon: 'i-lucide-sun', class: 'text-warning', items: todos.value.filter(t => t.dueDate === today) },
  { id: 'upcoming', icon: 'i-lucide-calendar-days', class: 'text-info', items: todos.value.filter(t => t.dueDate && t.dueDate > today) },
  { id: 'someday', icon: 'i-lucide-cloud', class: 'text-secondary', items: todos.value.filter(t => !t.dueDate) }
].filter(section => section.items.length))

async function setDone(todo: TodoItem, done: boolean) {
  try {
    await (done ? update : updateDone)(todo.id, { done })
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}

const editing = ref<TodoItem>()
const converting = ref<TodoItem>()

function actions(todo: TodoItem): DropdownMenuItem[] {
  return [
    { label: t('todos.actions.edit'), icon: 'i-lucide-pencil', onSelect: () => editing.value = todo },
    ...(canEdit.value ? [{ label: t('todos.actions.convert'), icon: 'i-lucide-folder-input', onSelect: () => converting.value = todo }] : []),
    { label: t('todos.actions.delete'), icon: 'i-lucide-trash', color: 'error' as const, onSelect: () => remove(todo.id).catch(error => toast.add({ title: errorMessage(error), color: 'error' })) }
  ]
}

function formatDate(value: string) {
  return d(new Date(`${value}T00:00:00`), { weekday: 'short', day: 'numeric', month: 'short' })
}
</script>

<template>
  <UDashboardPanel id="todos">
    <template #header>
      <UDashboardNavbar :title="t('todos.title')">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>
        <template #right>
          <NotificationsButton />
        </template>
      </UDashboardNavbar>

      <UDashboardToolbar>
        <template #left>
          <UTabs
            v-model="view"
            :items="viewItems"
            :content="false"
            size="xs"
          />
        </template>
      </UDashboardToolbar>
    </template>

    <template #body>
      <template v-if="view === 'open'">
        <form class="flex flex-wrap gap-2" @submit.prevent="add">
          <UInput
            v-model="draft.title"
            icon="i-lucide-plus"
            :placeholder="t('todos.addPlaceholder')"
            class="min-w-64 flex-1"
            autofocus
          />
          <UInput v-model="draftDue" type="date" icon="i-lucide-calendar" />
          <UButton type="submit" :label="t('todos.add')" :disabled="!draft.title.trim()" />
        </form>

        <UEmpty
          v-if="!todos.length"
          icon="i-lucide-list-todo"
          :title="t('todos.empty.title')"
          :description="t('todos.empty.description')"
        />

        <section v-for="section in sections" :key="section.id">
          <h2 class="mb-2 flex items-center gap-1.5 text-sm font-medium text-highlighted">
            <UIcon :name="section.icon" class="size-4" :class="section.class" />
            {{ t(`todos.sections.${section.id}`) }}
            <span class="text-muted font-normal">{{ section.items.length }}</span>
          </h2>
          <ul class="divide-y divide-default rounded-md border border-default">
            <li
              v-for="todo in section.items"
              :key="todo.id"
              class="flex items-center gap-3 px-3 py-2 transition-colors hover:bg-elevated/50"
            >
              <UCheckbox :model-value="false" :aria-label="t('todos.markDone', { title: todo.title })" @update:model-value="setDone(todo, true)" />
              <button type="button" class="min-w-0 flex-1 text-left" @click="editing = todo">
                <span class="block truncate">{{ todo.title }}</span>
                <span v-if="todo.notes" class="block truncate text-sm text-muted">{{ todo.notes }}</span>
              </button>
              <UBadge
                v-if="todo.dueDate && section.id !== 'today'"
                :label="formatDate(todo.dueDate)"
                icon="i-lucide-calendar"
                :color="section.id === 'overdue' ? 'error' : 'neutral'"
                :variant="section.id === 'overdue' ? 'soft' : 'outline'"
                class="rounded-full"
              />
              <UDropdownMenu :items="actions(todo)">
                <UButton
                  icon="i-lucide-ellipsis"
                  color="neutral"
                  variant="ghost"
                  :aria-label="t('todos.actions.label')"
                />
              </UDropdownMenu>
            </li>
          </ul>
        </section>
      </template>

      <template v-else>
        <UEmpty
          v-if="!doneTodos.length"
          icon="i-lucide-circle-check"
          :title="t('todos.emptyDone')"
        />
        <ul v-else class="divide-y divide-default rounded-md border border-default">
          <li
            v-for="todo in doneTodos"
            :key="todo.id"
            class="flex items-center gap-3 px-3 py-2"
          >
            <UCheckbox :model-value="true" :aria-label="t('todos.markOpen', { title: todo.title })" @update:model-value="setDone(todo, false)" />
            <span class="min-w-0 flex-1 truncate text-muted line-through">{{ todo.title }}</span>
            <span class="text-sm text-muted">{{ d(new Date(todo.doneAt!)) }}</span>
          </li>
        </ul>
      </template>

      <TodosEditModal :todo="editing" @close="editing = undefined" />
      <TodosConvertModal :todo="converting" @close="converting = undefined" />
    </template>
  </UDashboardPanel>
</template>
