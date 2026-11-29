import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { noteQuerySchema } from '#shared/schemas/memory'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { exportMemory } from '../../../../services/exports'
import { zip } from '../../../../utils/zip'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const { projectId } = await getValidatedQuery(event, noteQuerySchema)
  const { key, files } = await exportMemory(useDb(), user.id, workspaceId, projectId)
  return new Response(zip(files.map(file => ({ name: `${key}/${file.path}`, content: file.content }))), {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${key}-memory.zip"`
    }
  })
})
