import { defineEventHandler } from 'nuxt/server'
import { listViews } from '../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  return listViews(useDb(), auth)
})
