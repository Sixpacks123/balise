import { defineEventHandler } from 'nuxt/server'
import { getMyWhatsNext } from '../../services/whats-next'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  return getMyWhatsNext(useDb(), user.id)
})
