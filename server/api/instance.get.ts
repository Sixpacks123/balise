import { defineEventHandler } from 'nuxt/server'
import { getPublicInstance } from '../services/admin'

export default defineEventHandler(async (event) => {
  const { user } = await getUserSession(event)
  return getPublicInstance(useDb(), !!user)
})
