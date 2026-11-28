import { defineEventHandler } from 'nuxt/server'
import { getPasswordLoginPolicy, getRegistrationMode } from '../../services/admin'

export default defineEventHandler(async () => {
  const db = useDb()
  const [registration, passwordLogin] = await Promise.all([getRegistrationMode(db), getPasswordLoginPolicy(db)])
  return { registration, passwordLogin, providers: ssoProviders() }
})
