import { createError, defineEventHandler } from 'nuxt/server'
import { findActiveUser } from '../services/users'

export default defineEventHandler(async (event) => {
  const path = event.url.pathname
  if (!path.startsWith('/api/') || path.startsWith('/api/v1/') || path.startsWith('/api/auth/')) {
    return
  }
  const { user } = await getUserSession(event)
  if (user && !(await findActiveUser(useDb(), user.id))) {
    await clearUserSession(event)
    throw createError({ status: 401, message: 'Account not found or disabled' })
  }
})
