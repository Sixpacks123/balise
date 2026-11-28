import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { v1GitlabIssueSchema, v1TaskRefParamsSchema } from '#shared/schemas/v1'
import { linkGitlabIssue } from '../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { ref } = readValidatedParams(event, v1TaskRefParamsSchema)
  const { iid } = await readValidatedBody(event, v1GitlabIssueSchema)
  return linkGitlabIssue(useDb(), useGitlabClient(), auth, ref, iid)
})
