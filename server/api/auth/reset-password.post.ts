import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { resetPasswordSchema } from '#shared/schemas/auth'
import { resetPassword } from '../../services/passwords'

export default defineEventHandler(async (event) => {
  const input = await readValidatedBody(event, resetPasswordSchema)
  const user = await resetPassword(useDb(), input.token, await hashPassword(input.password))
  await setUserSession(event, { user: { id: user.id, email: user.email, name: user.name } })
  return { id: user.id }
})
