import { createError, defineEventHandler } from 'nuxt/server'
import { scopeForMethod } from '../services/tokens'

const publicPaths = ['/api/v1/openapi.json', '/api/v1/docs']

export default defineEventHandler(async (event) => {
  const path = event.url.pathname
  if (!path.startsWith('/api/v1/') || publicPaths.includes(path)) {
    return
  }
  const auth = await authenticateToken(event)
  if (!auth.scopes.includes(scopeForMethod(event.req.method))) {
    throw createError({ status: 403, message: 'Token scope does not allow this method' })
  }
  event.context.auth = auth
})
