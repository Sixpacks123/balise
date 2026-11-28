import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { instanceSettingsSchema } from '#shared/schemas/admin'
import { updateInstanceSettings } from '../../services/admin'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const input = await readValidatedBody(event, instanceSettingsSchema)
  const settings = await updateInstanceSettings(useDb(), user.id, input, { ssoEnabled: ssoProviders().length > 0 })
  if (input.registration) {
    await audit(event, { actorId: user.id, action: 'instance.registration_changed', data: { registration: settings.registration } })
  }
  if (input.twoFactor) {
    await audit(event, { actorId: user.id, action: 'instance.two_factor_policy_changed', data: { twoFactor: settings.twoFactor } })
  }
  if (input.passwordLogin) {
    await audit(event, { actorId: user.id, action: 'instance.password_login_changed', data: { passwordLogin: settings.passwordLogin } })
  }
  if (input.announcement !== undefined) {
    await audit(event, { actorId: user.id, action: 'instance.announcement_changed', data: { announcement: settings.announcement } })
  }
  if (input.name) {
    await audit(event, { actorId: user.id, action: 'instance.name_changed', data: { name: settings.name } })
  }
  if (input.defaultInviteRole) {
    await audit(event, { actorId: user.id, action: 'instance.default_invite_role_changed', data: { defaultInviteRole: settings.defaultInviteRole } })
  }
  if (input.allowedEmailDomains) {
    await audit(event, { actorId: user.id, action: 'instance.email_domains_changed', data: { allowedEmailDomains: settings.allowedEmailDomains } })
  }
  return settings
})
