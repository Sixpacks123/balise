import { createError } from 'nuxt/server'
import { resolveSession, revokeSession } from '../services/sessions'

export default defineNitroPlugin(() => {
  sessionHooks.hook('fetch', async (session) => {
    if (!session.user) {
      return
    }
    const sessionId = session.secure?.sessionId
    if (!sessionId || !(await resolveSession(useDb(), sessionId, session.user.id))) {
      throw createError({ status: 401, message: 'Session expired' })
    }
  })

  sessionHooks.hook('clear', async (session, event) => {
    if (session.user && session.secure?.sessionId) {
      await revokeSession(useDb(), session.user.id, session.secure.sessionId).catch(() => {})
      await audit(event, { actorId: session.user.id, action: 'auth.logout' })
    }
  })
})
