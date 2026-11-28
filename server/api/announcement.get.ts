import { defineEventHandler } from 'nuxt/server'
import { getAnnouncement } from '../services/admin'

export default defineEventHandler(async (event) => {
  await requireUserSession(event)
  return { announcement: await getAnnouncement(useDb()) }
})
