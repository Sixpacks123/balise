import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { workloadQuerySchema } from '#shared/schemas/workload'
import { getWorkload } from '../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { today } = await getValidatedQuery(event, workloadQuerySchema)
  return getWorkload(useDb(), auth, today)
})
