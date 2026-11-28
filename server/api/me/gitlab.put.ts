import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { gitlabAccountSchema } from '#shared/schemas/auth'
import { linkGitlabAccount } from '../../services/users'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { username } = await readValidatedBody(event, gitlabAccountSchema)
  return linkGitlabAccount(useDb(), useGitlabClient(), user.id, username)
})
