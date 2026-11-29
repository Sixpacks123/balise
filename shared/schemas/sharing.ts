import * as z from 'zod'
import { taskStatuses } from './tasks'

export const shareExpiries = [7, 30, 90] as const

export const createShareLinkSchema = z.object({
  projectId: z.uuid(),
  releaseId: z.uuid().nullable().default(null),
  /** Days until the link stops working, or null for no end. */
  expiresInDays: z.literal(shareExpiries).nullable().default(30),
  password: z.string().min(8).max(200).nullable().default(null),
  showNotes: z.boolean().default(true)
})

export const shareLinkParamsSchema = z.object({
  workspaceId: z.uuid(),
  linkId: z.uuid()
})

/** The token of the URL: the id of the link, then its secret. */
export const shareTokenParamsSchema = z.object({
  token: z.string()
    .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[\w-]{43}$/)
    .transform((value) => {
      const [id, secret] = value.split('.')
      return { id: id!, secret: secret! }
    })
})

const progress = z.object({ done: z.number(), total: z.number() })

const publicTask = z.object({
  title: z.string(),
  status: z.enum(taskStatuses)
})

/**
 * What a public link shows, and nothing else: parsing drops any other field.
 * Never comments, assignees, descriptions, GitLab links or documents.
 */
export const publicShareSchema = z.object({
  kind: z.enum(['roadmap', 'release']),
  projectName: z.string(),
  milestones: z.array(z.object({
    name: z.string(),
    targetDate: z.string().nullable(),
    closed: z.boolean(),
    progress,
    tasks: z.array(publicTask)
  })),
  releases: z.array(z.object({
    name: z.string(),
    targetDate: z.string().nullable(),
    releasedAt: z.date().nullable(),
    notes: z.string().nullable(),
    progress,
    tasks: z.array(publicTask)
  }))
})

export type CreateShareLinkInput = z.output<typeof createShareLinkSchema>
export type PublicShare = z.output<typeof publicShareSchema>
