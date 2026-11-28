import { defineEventHandler } from 'nuxt/server'
import { listWorkspacesForUser } from '../../services/workspaces'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  return listWorkspacesForUser(useDb(), user.id)
})
