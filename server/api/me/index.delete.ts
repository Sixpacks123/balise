import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { deleteAccountSchema } from '#shared/schemas/auth'
import { deleteOwnAccount } from '../../services/account'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { email } = await readValidatedBody(event, deleteAccountSchema)
  await deleteOwnAccount(useDb(), user.id, email)
  await audit(event, { actorId: null, action: 'user.self_deleted', targetType: 'user', targetId: user.id })
  await clearUserSession(event)
  return { ok: true }
})
