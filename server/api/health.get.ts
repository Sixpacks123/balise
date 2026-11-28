import { createError, defineEventHandler } from 'nuxt/server'

export default defineEventHandler(async () => {
  try {
    await usePgClient()`select 1`
  } catch {
    throw createError({ status: 503, message: 'Database unavailable' })
  }
  return { status: 'ok' }
})
