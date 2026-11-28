import { defineEventHandler } from 'nuxt/server'
import { getTwoFactorPolicy, isTwoFactorRequired } from '../../services/two-factor'
import { getProfile } from '../../services/users'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const db = useDb()
  const profile = await getProfile(db, user.id)
  const twoFactorSetupRequired = !profile.twoFactorEnabled && isTwoFactorRequired(await getTwoFactorPolicy(db), profile.isAdmin)
  return { ...profile, twoFactorSetupRequired }
})
