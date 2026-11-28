import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { projectParamsSchema } from '#shared/schemas/projects'
import { roadmapExportQuerySchema } from '#shared/schemas/tasks'
import { exportRoadmapDocx, exportRoadmapMarkdown } from '../../../../../services/exports'
import { getProject } from '../../../../../services/projects'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, projectId } = readValidatedParams(event, projectParamsSchema)
  const { format } = await getValidatedQuery(event, roadmapExportQuerySchema)
  const db = useDb()
  const project = await getProject(db, user.id, workspaceId, projectId)
  const body = format === 'md'
    ? await exportRoadmapMarkdown(db, user.id, workspaceId, projectId)
    : await exportRoadmapDocx(db, user.id, workspaceId, projectId)
  return new Response(body, {
    headers: {
      'Content-Type': format === 'md' ? 'text/markdown; charset=utf-8' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'Content-Disposition': `attachment; filename="${project.key}-roadmap.${format}"`
    }
  })
})
