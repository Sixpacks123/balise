import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { v1TaskRefParamsSchema } from '#shared/schemas/v1'
import { unlinkGitlabIssue } from '../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { ref } = readValidatedParams(event, v1TaskRefParamsSchema)
  await unlinkGitlabIssue(useDb(), auth, ref)
  setResponseStatus(event, 204)
})
