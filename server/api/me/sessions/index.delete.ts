import { defineEventHandler } from 'nuxt/server'
import { revokeSessions } from '../../../services/sessions'

export default defineEventHandler(async (event) => {
  const { user, sessionId } = await requireSessionId(event)
  return { revoked: await revokeSessions(useDb(), user.id, { except: sessionId }) }
})
