import type { InternalApi } from 'nitropack/types'
import type { ConvertTodoInput, CreateTodoInput, UpdateTodoInput } from '#shared/schemas/todos'

export type TodoItem = InternalApi['/api/workspaces/:workspaceId/todos']['get'][number]

/** Personal to-dos of the signed-in user: open ones, or the recently done ones with `done`. */
export function useTodos(done: MaybeRefOrGetter<boolean> = false) {
  const { workspaceId, base } = useWorkspaceApi()
  const { user } = useUserSession()
  const { data: todos, refresh, status } = useFetch(() => `${base.value}/todos`, {
    key: computed(() => `todos-${workspaceId.value}-${toValue(done) ? 'done' : 'open'}`),
    query: computed(() => ({ done: toValue(done) })),
    default: () => [],
    immediate: !!workspaceId.value,
    watch: [workspaceId, () => toValue(done)]
  })

  useActivityEvents((event) => {
    if (event.entityType === 'todo' && event.entityId === user.value?.id) refresh()
  })

  const todoUrl = (id: string): `/api/workspaces/${string}/todos/${string}` => `${base.value}/todos/${id}`

  async function create(input: CreateTodoInput) {
    const todo = await $fetch(`${base.value}/todos`, { method: 'POST', body: input })
    await refresh()
    return todo
  }

  async function update(id: string, changes: UpdateTodoInput) {
    await $fetch(todoUrl(id), { method: 'PATCH', body: changes })
    await refresh()
  }

  async function remove(id: string) {
    await $fetch(todoUrl(id), { method: 'DELETE' })
    await refresh()
  }

  async function convert(id: string, input: ConvertTodoInput) {
    const task = await $fetch(`${todoUrl(id)}/convert`, { method: 'POST', body: input })
    await refresh()
    return task
  }

  return { todos, refresh, status, create, update, remove, convert }
}
