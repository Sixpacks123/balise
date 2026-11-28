import { shallowReactive } from 'vue'

/** `keys` uses the syntax of defineShortcuts: `c`, `g-h` (g then h), `?`. `label` is an i18n key. */
export type Shortcut = { keys: string, label: string, run: () => unknown }

type Group = { title: string, shortcuts: Shortcut[] }

// Filled on the client only, by the mounted components, so the server never shares it between requests.
const groups = shallowReactive(new Map<symbol, () => Group>())

/**
 * Declares the shortcuts of a page or component. They work while it is mounted,
 * and the help modal lists them under `title` (an i18n key).
 */
export function useShortcuts(title: string, shortcuts: MaybeRefOrGetter<Shortcut[]>) {
  const id = Symbol(title)
  onMounted(() => groups.set(id, () => ({ title, shortcuts: toValue(shortcuts) })))
  onBeforeUnmount(() => groups.delete(id))
}

/** Shortcuts of the mounted page, for the help modal and the single keyboard listener. */
export function useShortcutGroups() {
  return computed(() => [...groups.values()].map(group => group()).filter(group => group.shortcuts.length))
}
