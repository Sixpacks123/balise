import { defineEventHandler, readValidatedBody, setResponseStatus } from 'nuxt/server'
import { v1GitlabIssueSchema, v1ProjectParamsSchema } from '#shared/schemas/v1'
import { importGitlabIssue } from '../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { key } = readValidatedParams(event, v1ProjectParamsSchema)
  const { iid } = await readValidatedBody(event, v1GitlabIssueSchema)
  const task = await importGitlabIssue(useDb(), useGitlabClient(), auth, key, iid)
  setResponseStatus(event, 201)
  return task
})
