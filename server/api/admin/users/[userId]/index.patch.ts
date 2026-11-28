import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { updateUserSchema, userParamsSchema } from '#shared/schemas/admin'
import { updateUser } from '../../../../services/admin'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { userId } = readValidatedParams(event, userParamsSchema)
  const input = await readValidatedBody(event, updateUserSchema)
  const updated = await updateUser(useDb(), user.id, userId, input)
  if (input.disabled !== undefined) {
    await audit(event, { actorId: user.id, action: input.disabled ? 'user.disabled' : 'user.enabled', targetType: 'user', targetId: userId })
  }
  if (input.isAdmin !== undefined) {
    await audit(event, { actorId: user.id, action: input.isAdmin ? 'user.admin_granted' : 'user.admin_revoked', targetType: 'user', targetId: userId })
  }
  return updated
})
