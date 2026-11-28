import { createSharedComposable } from '@vueuse/core'

const _useDashboard = () => {
  const router = useRouter()

  defineShortcuts({
    'g-h': () => router.push('/'),
    'g-p': () => router.push('/projects'),
    'g-s': () => router.push('/settings/members')
  })
}

export const useDashboard = createSharedComposable(_useDashboard)
