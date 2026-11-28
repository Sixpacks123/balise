import { defineEventHandler } from 'nuxt/server'
import { getTwoFactorStatus } from '../../../services/two-factor'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  return getTwoFactorStatus(useDb(), user.id)
})
