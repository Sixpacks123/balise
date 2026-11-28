import { createError, deriveSecret, getRequestHeader, getRequestIP, type RequestEvent } from 'nuxt/server'
import type { User } from '#auth-utils'
import type { IdentityProvider } from '#shared/schemas/admin'
import { createSession, type ClientInfo } from '../services/sessions'
import { recordLogin } from '../services/users'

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

export async function completeLogin(event: RequestEvent, user: User, method: 'password' | IdentityProvider = 'password') {
  await startSession(event, user)
  await recordLogin(useDb(), user.id)
  await audit(event, { actorId: user.id, action: 'auth.login', data: { method } })
}

const PENDING_TWO_FACTOR_MS = 5 * 60 * 1000

export async function requireSecondFactor(event: RequestEvent, userId: string) {
  await replaceUserSession(event, { secure: { pendingTwoFactor: { userId, expiresAt: Date.now() + PENDING_TWO_FACTOR_MS } } })
}

export function twoFactorKey() {
  return deriveSecret('balise:totp')
}

export async function requireSessionId(event: RequestEvent) {
  const session = await requireUserSession(event)
  if (!session.secure?.sessionId) {
    throw createError({ status: 401, message: 'Session expired' })
  }
  return { user: session.user, sessionId: session.secure.sessionId }
}
