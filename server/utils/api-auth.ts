import { createError, getRequestHeader, type RequestEvent } from 'nuxt/server'
import { resolveApiToken, type ApiAuth } from '../services/tokens'

export async function authenticateToken(event: RequestEvent): Promise<ApiAuth> {
  const header = getRequestHeader(event, 'authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : ''
  const auth = token ? await resolveApiToken(useDb(), token) : null
  if (!auth) {
    throw createError({ status: 401, message: 'Invalid API token' })
  }
  return { userId: auth.userId, workspaceId: auth.workspaceId, role: auth.role, scopes: auth.scopes, agent: auth.agent, toolProfile: auth.toolProfile }
}

export function requireApiAuth(event: RequestEvent): ApiAuth {
  const auth = event.context.auth as ApiAuth | undefined
  if (!auth) {
    throw createError({ status: 401, message: 'Invalid API token' })
  }
  return auth
}
