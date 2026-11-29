import { defineEventHandler } from 'nuxt/server'
import { listTemplates } from '../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  return listTemplates(useDb(), auth)
})
