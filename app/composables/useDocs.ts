import type { ButtonProps } from '@nuxt/ui'

/** Links to the user documentation, whose address an instance can change with NUXT_PUBLIC_DOCS_URL. */
export function useDocs() {
  const { docsUrl } = useRuntimeConfig().public
  const { t } = useI18n()

  const docsLink = (path: string) => `${docsUrl}${path}`

  /** The "Learn more" action of an empty state. */
  const docsAction = (path: string): ButtonProps => ({ label: t('common.learnMore'), icon: 'i-lucide-book-open', color: 'neutral', variant: 'link', to: docsLink(path), target: '_blank' })

  return { docsLink, docsAction }
}
