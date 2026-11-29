import * as z from 'zod'

export const journalTaskActions = ['created', 'started', 'done', 'commented'] as const
export type JournalTaskAction = typeof journalTaskActions[number]

export const journalMergeRequestActions = ['opened', 'reviewed', 'merged'] as const
export type JournalMergeRequestAction = typeof journalMergeRequestActions[number]

/** Longest period read at once: enough for a monthly report. */
export const journalMaxDays = 62

function isTimeZone(value: string) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value })
    return true
  } catch {
    return false
  }
}

const day = z.iso.date()
export const timeZoneSchema = z.string().min(1).max(64).refine(isTimeZone, 'Unknown time zone')

export const journalQuerySchema = z.object({
  from: day.describe('First day, YYYY-MM-DD'),
  to: day.describe('Last day, YYYY-MM-DD'),
  timeZone: timeZoneSchema.default('UTC').describe('IANA time zone the days are counted in, e.g. Europe/Paris')
})
  .refine(query => query.from <= query.to, { message: 'from must not be after to', path: ['to'] })
  .refine(query => (Date.parse(query.to) - Date.parse(query.from)) / 86_400_000 < journalMaxDays, { message: `At most ${journalMaxDays} days at once`, path: ['to'] })

export const teamJournalQuerySchema = z.object({
  date: day.describe('Day, YYYY-MM-DD'),
  timeZone: timeZoneSchema.default('UTC').describe('IANA time zone the day is counted in, e.g. Europe/Paris')
})

export const journalNoteParamsSchema = z.object({
  workspaceId: z.uuid(),
  day
})

export const journalNoteSchema = z.object({
  body: z.string().max(20000)
})

export type JournalQuery = z.output<typeof journalQuerySchema>
export type TeamJournalQuery = z.output<typeof teamJournalQuerySchema>
