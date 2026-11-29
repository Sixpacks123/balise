import * as z from 'zod'

export const loginSchema = z.object({
  email: z.email().trim().toLowerCase(),
  password: z.string().min(1)
})

const password = z.string().min(8).max(200)

export const registerSchema = z.object({
  email: z.email().trim().toLowerCase(),
  name: z.string().trim().min(1).max(100),
  password,
  invitationToken: z.string().min(1).max(200).optional()
})

export const updateProfileSchema = z.object({
  email: z.email().trim().toLowerCase(),
  name: z.string().trim().min(1).max(100)
})

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: password
})

export const forgotPasswordSchema = z.object({
  email: z.email().trim().toLowerCase()
})

export const resetPasswordSchema = z.object({
  token: z.string().min(1).max(200),
  password
})

export const verifyEmailSchema = z.object({
  token: z.string().min(1).max(200)
})

export const invitationTokenParamsSchema = z.object({
  token: z.string().min(1).max(200)
})

export type LoginInput = z.output<typeof loginSchema>
export type RegisterInput = z.output<typeof registerSchema>
export const gitlabAccountSchema = z.object({
  username: z.string().trim().min(1).max(255).regex(/^[\w.-]+$/, 'GitLab username')
})

export type GitlabAccountInput = z.output<typeof gitlabAccountSchema>
export type UpdateProfileInput = z.output<typeof updateProfileSchema>
export type ChangePasswordInput = z.output<typeof changePasswordSchema>
export type ForgotPasswordInput = z.output<typeof forgotPasswordSchema>
export type ResetPasswordInput = z.output<typeof resetPasswordSchema>

export const sessionParamsSchema = z.object({
  sessionId: z.uuid()
})

export const twoFactorCodeSchema = z.object({
  code: z.string().trim().min(6).max(20)
})

export type TwoFactorCodeInput = z.output<typeof twoFactorCodeSchema>

export const deleteAccountSchema = z.object({
  email: z.string().trim().min(1)
})

export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>
