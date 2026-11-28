import { createError, getRequestHeader, getRequestIP, type RequestEvent } from 'nuxt/server'
import type { User } from '#auth-utils'
import { createSession, type ClientInfo } from '../services/sessions'

export function clientInfo(event: RequestEvent): ClientInfo {
  return {
    ip: getRequestIP(event, { xForwardedFor: useRuntimeConfig().trustProxy }) ?? null,
    userAgent: getRequestHeader(event, 'user-agent')?.slice(0, 500) ?? null
  }
}

export async function startSession(event: RequestEvent, user: User) {
  const sessionId = await createSession(useDb(), user.id, clientInfo(event), useRuntimeConfig().sessionMaxAgeDays)
  await replaceUserSession(event, { user: { id: user.id, email: user.email, name: user.name }, secure: { sessionId } })
  return sessionId
}

export async function requireSessionId(event: RequestEvent) {
  const session = await requireUserSession(event)
  if (!session.secure?.sessionId) {
    throw createError({ status: 401, message: 'Session expired' })
  }
  return { user: session.user, sessionId: session.secure.sessionId }
}
