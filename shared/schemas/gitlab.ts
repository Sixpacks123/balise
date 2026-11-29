import * as z from 'zod'

export const gitlabItemKinds = ['issue', 'merge_request', 'pipeline', 'tag', 'release', 'commit'] as const
export type GitlabItemKind = typeof gitlabItemKinds[number]

export const linkGitlabSchema = z.object({
  path: z.string().trim().min(1).max(300).regex(/^[\w.-]+(\/[\w.-]+)+$/, 'Path looks like group/project').describe('GitLab project path, e.g. group/project')
})

export const gitlabItemsQuerySchema = z.object({
  kind: z.enum(gitlabItemKinds).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50)
})

const user = z.object({ id: z.number().int(), username: z.string() }).partial().optional()
const people = z.array(z.object({ id: z.number().int(), username: z.string(), name: z.string().nullish() })).nullish()
const project = z.object({ id: z.number().int(), web_url: z.string() })

export const gitlabWebhookSchema = z.discriminatedUnion('object_kind', [
  z.object({
    object_kind: z.literal('issue'),
    project,
    user,
    object_attributes: z.object({
      iid: z.number().int(),
      title: z.string(),
      description: z.string().nullish(),
      state: z.string(),
      url: z.string(),
      due_date: z.string().nullish(),
      updated_at: z.string()
    })
  }),
  z.object({
    object_kind: z.literal('merge_request'),
    project,
    user,
    reviewers: people,
    assignees: people,
    object_attributes: z.object({
      iid: z.number().int(),
      title: z.string(),
      description: z.string().nullish(),
      state: z.string(),
      url: z.string(),
      source_branch: z.string(),
      target_branch: z.string().nullish(),
      author_id: z.number().int().nullish(),
      draft: z.boolean().nullish(),
      detailed_merge_status: z.string().nullish(),
      created_at: z.string().nullish(),
      updated_at: z.string()
    })
  }),
  z.object({
    object_kind: z.literal('pipeline'),
    project,
    user,
    commit: z.object({ title: z.string() }).partial().nullish(),
    object_attributes: z.object({
      id: z.number().int(),
      ref: z.string(),
      status: z.string(),
      created_at: z.string(),
      finished_at: z.string().nullish()
    })
  }),
  z.object({
    object_kind: z.literal('tag_push'),
    project,
    user_username: z.string().nullish(),
    ref: z.string(),
    after: z.string(),
    message: z.string().nullish()
  }),
  z.object({
    object_kind: z.literal('push'),
    project,
    user_id: z.number().int().nullish(),
    ref: z.string(),
    commits: z.array(z.object({
      id: z.string(),
      title: z.string(),
      message: z.string(),
      timestamp: z.string(),
      url: z.string(),
      author: z.object({ name: z.string(), email: z.string() }).partial().nullish()
    })).max(1000).default([])
  }),
  z.object({
    object_kind: z.literal('note'),
    project,
    user,
    issue: z.object({ iid: z.number().int() }).nullish()
  }),
  z.object({
    object_kind: z.literal('release'),
    project,
    action: z.string(),
    tag: z.string(),
    name: z.string().nullish(),
    url: z.string(),
    description: z.string().nullish(),
    released_at: z.string().nullish(),
    created_at: z.string()
  })
])

export const gitlabSyncModes = ['read', 'two_way'] as const
export type GitlabSyncMode = typeof gitlabSyncModes[number]

export const gitlabImportStates = ['none', 'opened', 'all'] as const

export const gitlabImportFilterSchema = z.object({
  importState: z.enum(gitlabImportStates).describe('In two-way mode, GitLab issues that become tasks on their own: none, open ones, or all'),
  importLabels: z.array(z.string().trim().min(1).max(255)).max(20).describe('Only issues with all these labels become tasks')
})
export type GitlabImportFilter = z.infer<typeof gitlabImportFilterSchema>

export const gitlabSyncModeSchema = z.object({
  mode: z.enum(gitlabSyncModes).optional().describe('read: follow GitLab. two_way: also write task changes to linked GitLab issues'),
  followMergeRequests: z.boolean().optional().describe('Task status advances with the merge requests that cite it'),
  ...gitlabImportFilterSchema.partial().shape
}).refine(value => Object.values(value).some(field => field !== undefined), { message: 'Nothing to update' })

export const gitlabIssueSchema = z.object({
  iid: z.coerce.number().int().positive().describe('Issue number in the GitLab project (iid)')
})

export type GitlabWebhook = z.output<typeof gitlabWebhookSchema>
export type LinkGitlabInput = z.output<typeof linkGitlabSchema>
