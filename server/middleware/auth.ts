import { createError, defineEventHandler, getRequestHeader } from 'nuxt/server'
import { resolveApiToken, scopeForMethod } from '../services/tokens'

export default defineEventHandler(async (event) => {
  if (!event.url.pathname.startsWith('/api/v1/')) {
    return
  }
  const header = getRequestHeader(event, 'authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : ''
  const auth = token ? await resolveApiToken(useDb(), token) : null
  if (!auth) {
    throw createError({ status: 401, message: 'Invalid API token' })
  }
  if (!auth.scopes.includes(scopeForMethod(event.req.method))) {
    throw createError({ status: 403, message: 'Token scope does not allow this method' })
  }
  event.context.auth = { userId: auth.userId, workspaceId: auth.workspaceId, role: auth.role }
})
