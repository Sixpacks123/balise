import { defineEventHandler } from 'nuxt/server'
import { listUsers } from '../../../services/admin'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  return listUsers(useDb(), user.id)
})
