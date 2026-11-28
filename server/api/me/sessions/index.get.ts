import { defineEventHandler } from 'nuxt/server'
import { listSessions } from '../../../services/sessions'

export default defineEventHandler(async (event) => {
  const { user, sessionId } = await requireSessionId(event)
  return listSessions(useDb(), user.id, sessionId)
})
