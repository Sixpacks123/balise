import { defineEventHandler } from 'nuxt/server'
import { stopTimer } from '../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  return stopTimer(useDb(), auth)
})
