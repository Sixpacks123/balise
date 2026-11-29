import { createSharedComposable } from '@vueuse/core'

const _useDashboard = () => {
  const router = useRouter()
  const isNotificationsSlideoverOpen = ref(false)
  const isSearchOpen = ref(false)
  const isShortcutsHelpOpen = ref(false)

  useShortcuts('shortcuts.groups.global', [
    { keys: '/', label: 'shortcuts.search', run: () => isSearchOpen.value = true },
    { keys: 'g-h', label: 'shortcuts.goHome', run: () => router.push('/') },
    { keys: 'g-t', label: 'shortcuts.goTasks', run: () => router.push('/tasks') },
    { keys: 'g-f', label: 'shortcuts.goFocus', run: () => router.push('/focus') },
    { keys: 'g-i', label: 'shortcuts.goInbox', run: () => router.push('/tasks?tab=requests') },
    { keys: 'g-p', label: 'shortcuts.goProjects', run: () => router.push('/projects') },
    { keys: 'g-s', label: 'shortcuts.goSettings', run: () => router.push('/settings/members') },
    { keys: 'n', label: 'shortcuts.notifications', run: () => isNotificationsSlideoverOpen.value = !isNotificationsSlideoverOpen.value },
    { keys: '?', label: 'shortcuts.help', run: () => isShortcutsHelpOpen.value = true }
  ])

  // One listener for every declared shortcut, so that a chain like g-i never also runs the i of the page.
  // defineShortcuts already ignores keys typed in a field or in the editor.
  const groups = useShortcutGroups()
  defineShortcuts(computed(() => Object.fromEntries(groups.value.flatMap(group => group.shortcuts).map(shortcut => [shortcut.keys, () => shortcut.run()]))))

  return { isNotificationsSlideoverOpen, isSearchOpen, isShortcutsHelpOpen }
}

export const useDashboard = createSharedComposable(_useDashboard)
