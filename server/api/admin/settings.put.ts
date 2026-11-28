import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { instanceSettingsSchema } from '#shared/schemas/admin'
import { updateInstanceSettings } from '../../services/admin'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const input = await readValidatedBody(event, instanceSettingsSchema)
  const settings = await updateInstanceSettings(useDb(), user.id, input)
  if (input.registration) {
    await audit(event, { actorId: user.id, action: 'instance.registration_changed', data: { registration: settings.registration } })
  }
  if (input.twoFactor) {
    await audit(event, { actorId: user.id, action: 'instance.two_factor_policy_changed', data: { twoFactor: settings.twoFactor } })
  }
  return settings
})
