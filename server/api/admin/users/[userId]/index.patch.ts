import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { updateUserSchema, userParamsSchema } from '#shared/schemas/admin'
import { updateUser } from '../../../../services/admin'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { userId } = readValidatedParams(event, userParamsSchema)
  const input = await readValidatedBody(event, updateUserSchema)
  return updateUser(useDb(), user.id, userId, input)
})
