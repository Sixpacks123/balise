import { defineEventHandler } from 'nuxt/server'
import { getOverview } from '../../services/overview'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  return getOverview(useDb(), user.id)
})
