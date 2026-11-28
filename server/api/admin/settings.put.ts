import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { instanceSettingsSchema } from '#shared/schemas/admin'
import { setRegistrationMode } from '../../services/admin'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { registration } = await readValidatedBody(event, instanceSettingsSchema)
  const settings = await setRegistrationMode(useDb(), user.id, registration)
  await audit(event, { actorId: user.id, action: 'instance.registration_changed', data: settings })
  return settings
})
