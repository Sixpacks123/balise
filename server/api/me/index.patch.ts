import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { updateProfileSchema } from '#shared/schemas/auth'
import { updateProfile } from '../../services/users'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const input = await readValidatedBody(event, updateProfileSchema)
  const profile = await updateProfile(useDb(), user.id, input)
  await replaceUserSession(event, { user: { id: profile.id, email: profile.email, name: profile.name } })
  return profile
})
