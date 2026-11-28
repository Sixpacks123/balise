import * as z from 'zod'

export const calendarContents = ['tasks', 'reminders', 'todos', 'planning'] as const
export const calendarLocales = ['en', 'fr'] as const

const include = z.array(z.enum(calendarContents)).min(1).transform(values => [...new Set(values)])

export const createCalendarFeedSchema = z.object({
  projectId: z.uuid().nullable().default(null),
  include: include.default([...calendarContents]),
  locale: z.enum(calendarLocales).default('en')
})

export const updateCalendarFeedSchema = z.object({
  include: include.optional(),
  locale: z.enum(calendarLocales).optional()
})

export const calendarFeedParamsSchema = z.object({
  workspaceId: z.uuid(),
  feedId: z.uuid()
})

export const calendarTokenParamsSchema = z.object({
  token: z.string().regex(/^cal_[\w-]{20,100}(\.ics)?$/).transform(value => value.replace(/\.ics$/, ''))
})

export type CalendarContent = typeof calendarContents[number]
export type CalendarLocale = typeof calendarLocales[number]
export type CreateCalendarFeedInput = z.output<typeof createCalendarFeedSchema>
export type UpdateCalendarFeedInput = z.output<typeof updateCalendarFeedSchema>
