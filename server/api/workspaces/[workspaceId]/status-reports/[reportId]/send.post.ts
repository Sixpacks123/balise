import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { sendStatusReportSchema, statusReportParamsSchema } from '#shared/schemas/status-reports'
import { statusReportHtml, statusReportMarkdown, statusReportRecipients } from '../../../../../services/status-reports'

/** Emails a published report. The link leads to the app, where the recipient's own rights apply. */
export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, reportId } = readValidatedParams(event, statusReportParamsSchema)
  const { locale, ...input } = await readValidatedBody(event, sendStatusReportSchema)
  const db = useDb()
  const recipients = await statusReportRecipients(db, user.id, workspaceId, reportId, input)
  const [{ report, markdown }, { html }] = await Promise.all([
    statusReportMarkdown(db, user.id, workspaceId, reportId, locale),
    statusReportHtml(db, user.id, workspaceId, reportId, locale)
  ])
  const link = appUrl(event, `/projects/${report.projectKey}/reports?report=${report.id}`)
  const subject = markdown.split('\n')[0]!.replace(/^# /, '')
  let sent = 0
  for (const to of recipients) {
    const ok = await sendMail({
      to,
      subject,
      text: `${markdown}\n${link}\n`,
      html: html.replace('</body>', `<p><a href="${link}">${link}</a></p>\n</body>`)
    }).catch(() => {
      console.error('[mail] status report email failed')
      return false
    })
    sent += ok ? 1 : 0
  }
  return { sent }
})
