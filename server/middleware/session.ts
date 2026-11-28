import { createError, defineEventHandler } from 'nuxt/server'
import { resolveSession } from '../services/sessions'

export default defineEventHandler(async (event) => {
  const path = event.url.pathname
  if (!path.startsWith('/api/') || path.startsWith('/api/v1/') || path.startsWith('/api/auth/') || path.startsWith('/api/_auth/')) {
    return
  }
  const { user, secure } = await getUserSession(event)
  if (user && !(secure?.sessionId && await resolveSession(useDb(), secure.sessionId, user.id))) {
    await clearUserSession(event)
    throw createError({ status: 401, message: 'Session expired' })
  }
})
