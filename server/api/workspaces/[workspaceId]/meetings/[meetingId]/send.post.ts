import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { meetingExportQuerySchema, meetingParamsSchema } from '#shared/schemas/meetings'
import { requireProjectRole } from '../../../../../services/access'
import { meetingMarkdown } from '../../../../../services/meetings'

/** Emails the minutes to the participants who have an account. */
export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, meetingId } = readValidatedParams(event, meetingParamsSchema)
  const { locale, timeZone } = await readValidatedBody(event, meetingExportQuerySchema)
  const db = useDb()
  const { meeting, people, markdown } = await meetingMarkdown(db, user.id, workspaceId, meetingId, locale, timeZone)
  await requireProjectRole(db, workspaceId, meeting.projectId, user.id, 'member')
  const recipients = people.filter(person => meeting.participantIds.includes(person.userId) && !person.agent)
  for (const person of recipients) {
    await sendMail({ to: person.email, subject: meeting.title, text: markdown })
  }
  return { sent: recipients.length }
})
