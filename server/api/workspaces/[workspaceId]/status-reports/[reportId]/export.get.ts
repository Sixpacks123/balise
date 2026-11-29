import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { statusReportExportQuerySchema, statusReportParamsSchema } from '#shared/schemas/status-reports'
import { statusReportHtml, statusReportMarkdown } from '../../../../../services/status-reports'

/** Markdown downloads; HTML opens in the browser, to print or save as PDF. */
export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, reportId } = readValidatedParams(event, statusReportParamsSchema)
  const { locale, format } = await getValidatedQuery(event, statusReportExportQuerySchema)
  const db = useDb()
  if (format === 'html') {
    const { html } = await statusReportHtml(db, user.id, workspaceId, reportId, locale)
    return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
  }
  const { report, markdown } = await statusReportMarkdown(db, user.id, workspaceId, reportId, locale)
  return new Response(markdown, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Content-Disposition': `attachment; filename="${report.projectKey}-status-${report.periodEnd}.md"`
    }
  })
})
