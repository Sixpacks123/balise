import { defineEventHandler } from 'nuxt/server'
import { listMembers } from '../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  return listMembers(useDb(), auth)
})
