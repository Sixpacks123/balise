import { defineEventHandler } from 'nuxt/server'
import { listLabels } from '../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  return listLabels(useDb(), auth)
})
