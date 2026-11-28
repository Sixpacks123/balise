import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { v1GitlabQuerySchema, v1ProjectParamsSchema } from '#shared/schemas/v1'
import { listProjectGitlab } from '../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { key } = readValidatedParams(event, v1ProjectParamsSchema)
  const query = await getValidatedQuery(event, v1GitlabQuerySchema)
  return listProjectGitlab(useDb(), auth, key, query)
})
