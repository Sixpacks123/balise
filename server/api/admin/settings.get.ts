import { defineEventHandler } from 'nuxt/server'
import { getRegistrationMode, requireInstanceAdmin } from '../../services/admin'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const db = useDb()
  await requireInstanceAdmin(db, user.id)
  return { registration: await getRegistrationMode(db) }
})
