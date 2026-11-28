import { defineEventHandler } from 'nuxt/server'
import { listMyMergeRequests } from '../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  return listMyMergeRequests(useDb(), auth)
})
