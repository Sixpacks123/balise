import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { createWorkspaceSchema } from '#shared/schemas/workspaces'
import { createWorkspace } from '../../services/workspaces'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const input = await readValidatedBody(event, createWorkspaceSchema)
  return createWorkspace(useDb(), user.id, input)
})
