import { defineEventHandler } from 'nuxt/server'
import { getTimer } from '../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  return getTimer(useDb(), auth)
})
