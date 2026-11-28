import { defineEventHandler } from 'nuxt/server'
import { exportAccountData } from '../../services/account'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const data = await exportAccountData(useDb(), user.id)
  await audit(event, { actorId: user.id, action: 'user.data_exported', targetType: 'user', targetId: user.id })
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="balise-account-${data.exportedAt.slice(0, 10)}.json"`
    }
  })
})
