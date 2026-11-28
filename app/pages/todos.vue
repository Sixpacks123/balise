<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'
import type { CreateTodoInput } from '#shared/schemas/todos'

const toast = useToast()
const { canEdit } = usePermissions()

const view = ref<'open' | 'done'>('open')
const viewItems = [
  { label: 'To do', icon: 'i-lucide-circle', value: 'open' },
  { label: 'Done', icon: 'i-lucide-circle-check', value: 'done' }
]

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
  { id: 'overdue', title: 'Overdue', items: todos.value.filter(t => t.dueDate && t.dueDate < today) },
  { id: 'today', title: 'Today', items: todos.value.filter(t => t.dueDate === today) },
  { id: 'upcoming', title: 'Upcoming', items: todos.value.filter(t => t.dueDate && t.dueDate > today) },
  { id: 'someday', title: 'No date', items: todos.value.filter(t => !t.dueDate) }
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
    { label: 'Edit', icon: 'i-lucide-pencil', onSelect: () => editing.value = todo },
    ...(canEdit.value ? [{ label: 'Move to a project', icon: 'i-lucide-folder-input', onSelect: () => converting.value = todo }] : []),
    { label: 'Delete', icon: 'i-lucide-trash', color: 'error' as const, onSelect: () => remove(todo.id).catch(error => toast.add({ title: errorMessage(error), color: 'error' })) }
  ]
}

function formatDate(value: string) {
  return new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
}
</script>

<template>
  <UDashboardPanel id="todos">
    <template #header>
      <UDashboardNavbar title="My to-dos">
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
            placeholder="Add a to-do and press Enter"
            class="min-w-64 flex-1"
            autofocus
          />
          <UInput v-model="draftDue" type="date" />
          <UButton type="submit" label="Add" :disabled="!draft.title.trim()" />
        </form>

        <UEmpty
          v-if="!todos.length"
          icon="i-lucide-list-todo"
          title="Nothing to do"
          description="Your to-dos are private: day-to-day things that belong to no project."
        />

        <section v-for="section in sections" :key="section.id">
          <h2 class="mb-2 text-sm font-medium" :class="section.id === 'overdue' ? 'text-error' : 'text-muted'">
            {{ section.title }}
          </h2>
          <ul class="divide-y divide-default rounded-md border border-default">
            <li
              v-for="todo in section.items"
              :key="todo.id"
              class="flex items-center gap-3 px-3 py-2"
            >
              <UCheckbox :model-value="false" :aria-label="`Mark ${todo.title} as done`" @update:model-value="setDone(todo, true)" />
              <button type="button" class="min-w-0 flex-1 text-left" @click="editing = todo">
                <span class="block truncate">{{ todo.title }}</span>
                <span v-if="todo.notes" class="block truncate text-sm text-muted">{{ todo.notes }}</span>
              </button>
              <UBadge
                v-if="todo.dueDate && section.id !== 'today'"
                :label="formatDate(todo.dueDate)"
                :color="section.id === 'overdue' ? 'error' : 'neutral'"
                variant="subtle"
              />
              <UDropdownMenu :items="actions(todo)">
                <UButton
                  icon="i-lucide-ellipsis"
                  color="neutral"
                  variant="ghost"
                  aria-label="Actions"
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
          title="Nothing done yet"
        />
        <ul v-else class="divide-y divide-default rounded-md border border-default">
          <li
            v-for="todo in doneTodos"
            :key="todo.id"
            class="flex items-center gap-3 px-3 py-2"
          >
            <UCheckbox :model-value="true" :aria-label="`Mark ${todo.title} as not done`" @update:model-value="setDone(todo, false)" />
            <span class="min-w-0 flex-1 truncate text-muted line-through">{{ todo.title }}</span>
            <span class="text-sm text-muted">{{ new Date(todo.doneAt!).toLocaleDateString() }}</span>
          </li>
        </ul>
      </template>

      <TodosEditModal :todo="editing" @close="editing = undefined" />
      <TodosConvertModal :todo="converting" @close="converting = undefined" />
    </template>
  </UDashboardPanel>
</template>
