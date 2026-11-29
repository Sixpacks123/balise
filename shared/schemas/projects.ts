import * as z from 'zod'

export const projectKeySchema = z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9]{1,9}$/, 'Key must be 2 to 10 letters or digits, starting with a letter')

export const projectKinds = ['development', 'general'] as const
export type ProjectKind = typeof projectKinds[number]

export const projectModules = ['cycles', 'gitlab', 'releases'] as const
export type ProjectModule = typeof projectModules[number]

/** A general project, outside software development, has no cycles, GitLab or releases. */
export const kindModules: Record<ProjectKind, readonly ProjectModule[]> = {
  development: projectModules,
  general: []
}

export function hasModule(project: { kind: ProjectKind }, module: ProjectModule) {
  return kindModules[project.kind].includes(module)
}

export const createProjectSchema = z.object({
  key: projectKeySchema,
  name: z.string().trim().min(1).max(100),
  description: z.string().max(5000).default(''),
  kind: z.enum(projectKinds).default('development'),
  templateId: z.uuid().optional().describe('Project template whose milestones and tasks the project starts with')
})

export const releaseNoteSectionSchema = z.object({
  labelId: z.uuid(),
  title: z.string().trim().min(1).max(60)
})

export const updateProjectSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().max(5000).optional(),
  kind: z.enum(projectKinds).optional(),
  archived: z.boolean().optional(),
  isPrivate: z.boolean().optional(),
  leadId: z.uuid().nullable().optional(),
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
