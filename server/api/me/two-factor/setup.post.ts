import { defineEventHandler } from 'nuxt/server'
import { renderSVG } from 'uqr'
import { startEnrollment } from '../../../services/two-factor'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { secret, uri } = await startEnrollment(useDb(), user.id, await twoFactorKey())
  return { secret, uri, qrCode: renderSVG(uri) }
})
