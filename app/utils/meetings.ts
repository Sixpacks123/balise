import type { UpdateMeetingBody } from '#shared/schemas/meetings'

/** The fields of a meeting as a form edits them: local date and time, agenda one item per line. */
export type MeetingForm = {
  title: string
  startsAt: string
  durationMinutes: number
  location: string
  participantIds: string[]
  guests: string[]
  agenda: string
}

function localDateTime(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** A new meeting starts at the next full hour. */
export function meetingForm(meeting?: { title: string, startsAt: string, durationMinutes: number, location: string, participantIds: string[], guests: string[], agenda: string[] }): MeetingForm {
  if (meeting) {
    const { title, durationMinutes, location, participantIds, guests } = meeting
    return { title, durationMinutes, location, participantIds, guests, startsAt: localDateTime(new Date(meeting.startsAt)), agenda: meeting.agenda.join('\n') }
  }
  const next = new Date()
  next.setHours(next.getHours() + 1, 0, 0, 0)
  return { title: '', startsAt: localDateTime(next), durationMinutes: 60, location: '', participantIds: [], guests: [], agenda: '' }
}

export function meetingBody(form: MeetingForm): Required<Omit<UpdateMeetingBody, 'notes'>> {
  return {
    ...form,
    startsAt: new Date(form.startsAt).toISOString(),
    agenda: form.agenda.split('\n').map(item => item.trim()).filter(Boolean)
  }
}
