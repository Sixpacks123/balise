export function errorMessage(error: unknown) {
  const data = (error as { data?: { message?: string } })?.data
  return data?.message ?? useNuxtApp().$i18n.t('errors.generic')
}
