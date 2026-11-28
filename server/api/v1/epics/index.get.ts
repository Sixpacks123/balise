import { defineEventHandler } from 'nuxt/server'
import { listEpics } from '../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  return listEpics(useDb(), auth)
})
