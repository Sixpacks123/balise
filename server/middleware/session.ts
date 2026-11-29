import { createError, defineEventHandler } from 'nuxt/server'
import { resolveSession } from '../services/sessions'
import { getTwoFactorPolicy, isTwoFactorRequired } from '../services/two-factor'

const allowedWithoutTwoFactor = ['/api/me', '/api/me/two-factor', '/api/instance', '/api/forms']

export default defineEventHandler(async (event) => {
  const path = event.url.pathname
  if (!path.startsWith('/api/') || path.startsWith('/api/v1/') || path.startsWith('/api/share/') || path.startsWith('/api/auth/') || path.startsWith('/api/_auth/')) {
    return
  }
  const { user, secure } = await getUserSession(event)
  if (!user) {
    return
  }
  const db = useDb()
  const session = secure?.sessionId ? await resolveSession(db, secure.sessionId, user.id) : null
  if (!session) {
    await clearUserSession(event)
    throw createError({ status: 401, message: 'Session expired' })
  }
  if (!session.twoFactorEnabled && !allowedWithoutTwoFactor.some(prefix => path === prefix || path.startsWith(`${prefix}/`))) {
    if (isTwoFactorRequired(await getTwoFactorPolicy(db), session.isAdmin)) {
      throw createError({ status: 403, message: 'Two-factor authentication required' })
    }
  }
})
