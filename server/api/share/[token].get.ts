import { defineEventHandler } from 'nuxt/server'
import { shareTokenParamsSchema } from '#shared/schemas/sharing'
import { getSharedView } from '../../services/sharing'

/**
 * Public: the secret in the link is the access, with the password when the link has one.
 * The page sends the password in a header on each request: nothing is kept once the tab is closed.
 */
export default defineEventHandler(async (event) => {
  event.res.headers.set('x-robots-tag', 'noindex')
  event.res.headers.set('cache-control', 'private, no-store')
  await limitByIp(event, 'share')
  const { token } = readValidatedParams(event, shareTokenParamsSchema)
  const password = event.req.headers.get('x-share-password') || undefined
  if (password) {
    await limitByIp(event, 'sharePassword')
  }
  return getSharedView(useDb(), token, password, verifyPassword)
})
