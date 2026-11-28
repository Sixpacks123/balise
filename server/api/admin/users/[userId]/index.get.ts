import { defineEventHandler } from 'nuxt/server'
import { userParamsSchema } from '#shared/schemas/admin'
import { getUserDetail } from '../../../../services/admin'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { userId } = readValidatedParams(event, userParamsSchema)
  return getUserDetail(useDb(), user.id, userId, { loginMaxAttempts: useRuntimeConfig().loginMaxAttempts })
})
