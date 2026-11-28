import { defineEventHandler } from 'nuxt/server'
import { unlinkGitlabAccount } from '../../services/users'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  return unlinkGitlabAccount(useDb(), user.id)
})
