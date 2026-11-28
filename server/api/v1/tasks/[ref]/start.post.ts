import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { v1StartTaskSchema, v1TaskRefParamsSchema } from '#shared/schemas/v1'
import { startTask } from '../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { ref } = readValidatedParams(event, v1TaskRefParamsSchema)
  const input = await readValidatedBody(event, v1StartTaskSchema)
  return startTask(useDb(), useGitlabClient(), auth, ref, input)
})
