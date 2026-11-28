import { defineEventHandler } from 'nuxt/server'
import { getInstanceSettings } from '../../services/admin'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  return { ...await getInstanceSettings(useDb(), user.id), ssoProviders: ssoProviders() }
})
