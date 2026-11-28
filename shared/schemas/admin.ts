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
