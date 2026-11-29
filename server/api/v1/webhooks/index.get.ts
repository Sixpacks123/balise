import { defineEventHandler } from 'nuxt/server'
import { listWebhooks } from '../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  return listWebhooks(useDb(), auth)
})
