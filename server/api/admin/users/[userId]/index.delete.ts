import { defineEventHandler } from 'nuxt/server'
import { userParamsSchema } from '#shared/schemas/admin'
import { deleteUser } from '../../../../services/admin'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { userId } = readValidatedParams(event, userParamsSchema)
  await deleteUser(useDb(), user.id, userId)
  await audit(event, { actorId: user.id, action: 'user.deleted', targetType: 'user', targetId: userId })
  return { ok: true }
})
