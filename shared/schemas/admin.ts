import * as z from 'zod'

export const registrationModes = ['open', 'invite', 'closed'] as const

export const twoFactorPolicies = ['optional', 'admins', 'all'] as const

export const passwordLoginPolicies = ['all', 'admins'] as const

/** Roles an invitation can carry by default: an owner is always chosen on purpose. */
export const inviteRoles = ['admin', 'member', 'guest', 'viewer'] as const

export const identityProviders = ['gitlab', 'oidc'] as const

export const instanceSettingsSchema = z.object({
  registration: z.enum(registrationModes).optional(),
  twoFactor: z.enum(twoFactorPolicies).optional(),
  passwordLogin: z.enum(passwordLoginPolicies).optional(),
  announcement: z.string().trim().max(500).optional(),
  name: z.string().trim().min(1).max(60).optional(),
  defaultInviteRole: z.enum(inviteRoles).optional(),
  allowedEmailDomains: z.array(z.string().trim().toLowerCase().regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/, 'Invalid domain')).max(50).optional()
})

export const updateUserSchema = z.object({
  disabled: z.boolean().optional(),
  isAdmin: z.boolean().optional()
}).refine(input => input.disabled !== undefined || input.isAdmin !== undefined, 'Nothing to update')

export const userParamsSchema = z.object({
  userId: z.uuid()
})

export const userStatuses = ['active', 'disabled', 'admin'] as const

export const userQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(userStatuses).optional(),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(25)
})

export const createUserSchema = z.object({
  email: z.email().trim().toLowerCase(),
  name: z.string().trim().min(1).max(100)
})

export const identityParamsSchema = z.object({
  userId: z.uuid(),
  identityId: z.uuid()
})

export const tokenIdParamsSchema = z.object({
  tokenId: z.uuid()
})

export type CreateUserInput = z.output<typeof createUserSchema>

export type RegistrationMode = typeof registrationModes[number]
export type TwoFactorPolicy = typeof twoFactorPolicies[number]
export type PasswordLoginPolicy = typeof passwordLoginPolicies[number]
export type InviteRole = typeof inviteRoles[number]
export type IdentityProvider = typeof identityProviders[number]
export type InstanceSettingsInput = z.output<typeof instanceSettingsSchema>

export const auditActions = [
  'auth.login',
  'auth.login_failed',
  'auth.login_locked',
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
  'user.created',
  'user.deleted',
  'user.self_deleted',
  'user.data_exported',
  'user.reset_link_created',
  'user.unlocked',
  'instance.registration_changed',
  'instance.two_factor_policy_changed',
  'instance.password_login_changed',
  'instance.announcement_changed',
  'instance.email_domains_changed',
  'instance.name_changed',
  'instance.default_invite_role_changed',
  'instance.test_email_sent',
  'auth.sso_linked',
  'user.identity_removed',
  'auth.two_factor_enabled',
  'auth.two_factor_disabled',
  'auth.two_factor_failed',
  'auth.recovery_codes_regenerated',
  'user.two_factor_reset',
  'token.created',
  'token.revoked',
  'share_link.created',
  'share_link.renewed',
  'share_link.revoked',
  'workspace.deleted',
  'workspace.ownership_transferred',
  'workspace.owner_assigned',
  'workspace.admin_joined'
] as const

export type AuditAction = typeof auditActions[number]

export const auditQuerySchema = z.object({
  actorId: z.uuid().optional(),
  action: z.enum(auditActions).optional(),
  before: z.coerce.date().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50)
})

export const assignOwnerSchema = z.object({
  email: z.email().trim().toLowerCase()
})

export type AssignOwnerInput = z.infer<typeof assignOwnerSchema>
