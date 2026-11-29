import * as z from 'zod'

const title = z.string().trim().min(1).max(200)
const agenda = z.array(z.string().trim().min(1).max(500)).max(50)
const guests = z.array(z.string().trim().min(1).max(100)).max(50).describe('Names of participants without an account')

const meetingFields = {
  title,
  startsAt: z.iso.datetime({ offset: true }).transform(value => new Date(value)),
  durationMinutes: z.number().int().min(5).max(24 * 60),
  location: z.string().trim().max(500).describe('Room or video call link'),
  agenda,
  notes: z.string().max(100000),
  participantIds: z.array(z.uuid()).max(100),
  guests
}

export const createMeetingSchema = z.object({
  ...meetingFields,
  projectId: z.uuid(),
  durationMinutes: meetingFields.durationMinutes.default(60),
  location: meetingFields.location.default(''),
  agenda: agenda.default([]),
  notes: meetingFields.notes.default(''),
  participantIds: meetingFields.participantIds.default([]),
  guests: guests.default([])
})

/** No defaults here: a field left out stays as it is. */
export const updateMeetingSchema = z.object(meetingFields).partial()

export const createMeetingTasksSchema = z.object({
  actions: z.array(z.string().trim().min(1).max(1000)).min(1).max(100).describe('Texts of the action lines to turn into tasks')
})

function isTimeZone(value: string) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value })
    return true
  } catch {
    return false
  }
}

export const meetingLocales = ['en', 'fr'] as const

export const meetingExportQuerySchema = z.object({
  locale: z.enum(meetingLocales).default('en'),
  timeZone: z.string().max(64).refine(isTimeZone, 'Unknown time zone').default('UTC')
})

export const meetingQuerySchema = z.object({
  projectId: z.uuid()
})

export const meetingParamsSchema = z.object({
  workspaceId: z.uuid(),
  meetingId: z.uuid()
})

export type MeetingLocale = typeof meetingLocales[number]
export type CreateMeetingInput = z.output<typeof createMeetingSchema>
export type UpdateMeetingInput = z.output<typeof updateMeetingSchema>
/** Bodies as the client sends them, with dates as ISO strings. */
export type CreateMeetingBody = z.input<typeof createMeetingSchema>
export type UpdateMeetingBody = z.input<typeof updateMeetingSchema>
