import { defineEventHandler } from 'nuxt/server'
import { listPendingApprovals } from '../../../v1/operations'

export default defineEventHandler((event) => {
  const auth = requireApiAuth(event)
  return listPendingApprovals(useDb(), auth)
})
