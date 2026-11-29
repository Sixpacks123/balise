import { defineEventHandler } from 'nuxt/server'
import { whatsNext } from '../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  return whatsNext(useDb(), auth)
})
