import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { v1TaskRefParamsSchema } from '#shared/schemas/v1'
import { createGitlabMergeRequest } from '../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { ref } = readValidatedParams(event, v1TaskRefParamsSchema)
  const mergeRequest = await createGitlabMergeRequest(useDb(), useGitlabClient(), auth, ref)
  setResponseStatus(event, 201)
  return mergeRequest
})
