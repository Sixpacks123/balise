import * as z from 'zod'

/** A day of work, for durations written in days. */
export const minutesPerDay = 8 * 60

const hours = /^\d+(?:[.,]\d+)?$/
const parts = /^(?:(\d+(?:[.,]\d+)?)[dj])?(?:(\d+(?:[.,]\d+)?)h)?(?:(\d+)(?:m(?:in)?)?)?$/

const number = (text: string | undefined) => text ? Number(text.replace(',', '.')) : 0

/** Minutes of a duration written in hours (`1.5`), or as `1h30`, `45m`, `2d` (or `2j`), `1d 4h`. Null when it cannot be read or is zero. */
export function parseDuration(text: string) {
  const value = text.trim().toLowerCase().replace(/\s+/g, '')
  const match = parts.exec(value)
  const minutes = hours.test(value)
    ? number(value) * 60
    : match ? number(match[1]) * minutesPerDay + number(match[2]) * 60 + number(match[3]) : 0
  const rounded = Math.round(minutes)
  return rounded > 0 ? rounded : null
}

export const entryMinutes = z.number().int().min(1).max(24 * 60)
export const estimateMinutes = z.number().int().min(1).max(100000)
export const note = z.string().trim().max(1000)

export const logTimeSchema = z.object({
  date: z.iso.date(),
  minutes: entryMinutes,
  note: note.default('')
})

export const updateTimeEntrySchema = z.object({
  date: z.iso.date().optional(),
  minutes: entryMinutes.optional(),
  note: note.optional()
}).refine(input => Object.values(input).some(value => value !== undefined), { message: 'Nothing to change' })

export const timeEntryQuerySchema = z.object({
  taskId: z.uuid().optional(),
  userId: z.uuid().optional(),
  projectId: z.uuid().optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional()
})

export const startTimerSchema = z.object({
  day: z.iso.date().describe('Local day of the person, for the time entry the timer makes')
})

export const timeExportQuerySchema = timeEntryQuerySchema.omit({ taskId: true })

export const timeEntryParamsSchema = z.object({
  workspaceId: z.uuid(),
  entryId: z.uuid()
})

/** A duration for the API: minutes as a number of hours, or a text such as `1h30`. */
export const durationSchema = z.union([z.number().positive(), z.string().max(50)]).transform((value, ctx) => {
  const minutes = typeof value === 'number' ? Math.round(value * 60) : parseDuration(value)
  if (!minutes) {
    ctx.addIssue({ code: 'custom', message: 'Duration looks like 1.5, 1h30, 45m or 2d' })
    return z.NEVER
  }
  return minutes
})

export type LogTimeInput = z.output<typeof logTimeSchema>
export type UpdateTimeEntryInput = z.output<typeof updateTimeEntrySchema>
export type TimeEntryQuery = z.output<typeof timeEntryQuerySchema>
export type TimeExportQuery = z.output<typeof timeExportQuerySchema>
