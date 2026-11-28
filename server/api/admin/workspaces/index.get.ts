import { defineEventHandler } from 'nuxt/server'
import { listAdminWorkspaces } from '../../../services/admin-workspaces'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  return listAdminWorkspaces(useDb(), user.id)
})
