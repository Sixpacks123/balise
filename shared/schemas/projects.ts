import * as z from 'zod'

export const projectKeySchema = z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9]{1,9}$/, 'Key must be 2 to 10 letters or digits, starting with a letter')

export const createProjectSchema = z.object({
  key: projectKeySchema,
  name: z.string().trim().min(1).max(100),
  description: z.string().max(5000).default('')
})

export const releaseNoteSectionSchema = z.object({
  labelId: z.uuid(),
  title: z.string().trim().min(1).max(60)
})

export const updateProjectSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().max(5000).optional(),
  archived: z.boolean().optional(),
  isPrivate: z.boolean().optional(),
  releaseNoteSections: z.array(releaseNoteSectionSchema).max(20).optional()
})

export const projectRoles = ['viewer', 'member', 'admin'] as const

export const setProjectMemberSchema = z.object({
  role: z.enum(projectRoles)
})

export const projectMemberParamsSchema = z.object({
  workspaceId: z.uuid(),
  projectId: z.uuid(),
  userId: z.uuid()
})

export const projectParamsSchema = z.object({
  workspaceId: z.uuid(),
  projectId: z.uuid()
})

export type CreateProjectInput = z.input<typeof createProjectSchema>
export type ReleaseNoteSection = z.output<typeof releaseNoteSectionSchema>
export type UpdateProjectInput = z.output<typeof updateProjectSchema>
export type SetProjectMemberInput = z.output<typeof setProjectMemberSchema>
