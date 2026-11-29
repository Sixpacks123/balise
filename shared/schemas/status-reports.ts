import * as z from 'zod'

export const reportWeathers = ['sunny', 'cloudy', 'stormy'] as const
export type ReportWeather = typeof reportWeathers[number]

/** Longest period a report covers. */
export const maxReportDays = 92

const day = z.iso.date()

export const createStatusReportSchema = z.object({
  projectId: z.uuid(),
  periodStart: day.optional().describe('Defaults to six days before the end'),
  periodEnd: day.optional().describe('Defaults to today')
})

export const updateStatusReportSchema = z.object({
  periodStart: day,
  periodEnd: day,
  weather: z.enum(reportWeathers),
  comment: z.string().max(100000),
  excludedTaskIds: z.array(z.uuid()).max(1000).describe('Tasks left out of the report')
}).partial()

export const statusReportQuerySchema = z.object({
  projectId: z.uuid()
})

export const statusReportParamsSchema = z.object({
  workspaceId: z.uuid(),
  reportId: z.uuid()
})

export const reportLocales = ['en', 'fr'] as const
export type ReportLocale = typeof reportLocales[number]

export const statusReportExportQuerySchema = z.object({
  locale: z.enum(reportLocales).default('en'),
  format: z.enum(['markdown', 'html']).default('markdown')
})

export const sendStatusReportSchema = z.object({
  locale: z.enum(reportLocales).default('en'),
  userIds: z.array(z.uuid()).max(200).default([]),
  emails: z.array(z.email()).max(50).default([])
}).refine(value => value.userIds.length + value.emails.length > 0, { message: 'Choose at least one recipient' })

export type CreateStatusReportInput = z.output<typeof createStatusReportSchema>
export type UpdateStatusReportInput = z.output<typeof updateStatusReportSchema>
export type SendStatusReportInput = z.output<typeof sendStatusReportSchema>

export type ReportLine = { taskId: string, ref: string, title: string, assignee: string | null, dueDate: string | null }
export type ReportPlan = {
  kind: 'milestone' | 'release'
  name: string
  targetDate: string | null
  health: 'on_track' | 'needs_attention' | 'at_risk' | null
  done: number
  total: number
}

/** What a report computes from the tasks. It is stored when the report is published, and stays as it was. */
export type ReportContent = {
  done: ReportLine[]
  overdue: ReportLine[]
  upcoming: ReportLine[]
  blocked: (ReportLine & { blockedBy: string[] })[]
  created: (ReportLine & { fromIntake: boolean })[]
  plans: ReportPlan[]
}

export const reportSections = ['done', 'overdue', 'upcoming', 'blocked', 'created'] as const
export type ReportSection = typeof reportSections[number]
