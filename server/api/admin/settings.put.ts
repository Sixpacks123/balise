import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { instanceSettingsSchema } from '#shared/schemas/admin'
import { setRegistrationMode } from '../../services/admin'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { registration } = await readValidatedBody(event, instanceSettingsSchema)
  return setRegistrationMode(useDb(), user.id, registration)
})
