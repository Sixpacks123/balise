import { defineEventHandler } from 'nuxt/server'
import { getProfile } from '../../services/users'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  return getProfile(useDb(), user.id)
})
