import * as z from 'zod'

export const registrationModes = ['open', 'invite', 'closed'] as const

export const instanceSettingsSchema = z.object({
  registration: z.enum(registrationModes)
})

export const updateUserSchema = z.object({
  disabled: z.boolean().optional(),
  isAdmin: z.boolean().optional()
}).refine(input => input.disabled !== undefined || input.isAdmin !== undefined, 'Nothing to update')

export const userParamsSchema = z.object({
  userId: z.uuid()
})

export type RegistrationMode = typeof registrationModes[number]
export type InstanceSettingsInput = z.output<typeof instanceSettingsSchema>

export const auditActions = [
  'auth.login',
  'auth.login_failed',
  'auth.logout',
  'auth.register',
  'auth.password_changed',
  'auth.password_reset_requested',
  'auth.password_reset',
  'user.disabled',
  'user.enabled',
  'user.admin_granted',
  'user.admin_revoked',
  'user.sessions_revoked',
  'instance.registration_changed',
  'token.created',
  'token.revoked',
  'workspace.deleted',
  'workspace.ownership_transferred'
] as const

export type AuditAction = typeof auditActions[number]

export const auditQuerySchema = z.object({
  actorId: z.uuid().optional(),
  action: z.enum(auditActions).optional(),
  before: z.coerce.date().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50)
})
