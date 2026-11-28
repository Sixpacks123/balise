import { defineEventHandler } from 'nuxt/server'
import { getRegistrationMode } from '../../services/admin'

export default defineEventHandler(async () => {
  return { registration: await getRegistrationMode(useDb()) }
})
