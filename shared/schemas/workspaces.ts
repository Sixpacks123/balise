import * as z from 'zod'
import { toolProfiles } from './agents'

export const roles = ['owner', 'admin', 'member', 'guest', 'viewer'] as const
export type Role = typeof roles[number]
export const tokenScopes = ['read', 'write'] as const

export const createWorkspaceSchema = z.object({
  name: z.string().trim().min(1).max(100)
})

export const renameWorkspaceSchema = createWorkspaceSchema

export const transferOwnershipSchema = z.object({
  userId: z.uuid()
})

export const addMemberSchema = z.object({
  email: z.email().trim().toLowerCase(),
  role: z.enum(roles),
  projectIds: z.array(z.uuid()).max(500).default([])
})

export const guestProjectsSchema = z.object({
  projectIds: z.array(z.uuid()).max(500)
})

export const updateMemberSchema = z.object({
  role: z.enum(roles)
})

export const tokenExpirations = [30, 90, 365] as const

export const createTokenSchema = z.object({
  name: z.string().trim().min(1).max(100),
  scopes: z.array(z.enum(tokenScopes)).min(1),
  toolProfile: z.enum(toolProfiles).default('full'),
  expiresInDays: z.union([z.literal(30), z.literal(90), z.literal(365)]).nullable().default(90)
})

export const workspaceParamsSchema = z.object({
  workspaceId: z.uuid()
})

export const memberParamsSchema = workspaceParamsSchema.extend({
  userId: z.uuid()
})

export const invitationParamsSchema = workspaceParamsSchema.extend({
  invitationId: z.uuid()
})

export const tokenParamsSchema = workspaceParamsSchema.extend({
  tokenId: z.uuid()
})

export type CreateWorkspaceInput = z.output<typeof createWorkspaceSchema>
export type AddMemberInput = z.output<typeof addMemberSchema>
export const tokenListQuerySchema = z.object({
  all: z.stringbool().optional()
})

export type CreateTokenInput = z.output<typeof createTokenSchema>

export const activityQuerySchema = z.object({
  before: z.coerce.date().optional(),
  taskId: z.uuid().optional(),
  agents: z.stringbool().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50)
})
