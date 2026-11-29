import { defineEventHandler } from 'nuxt/server'
import { getWorkload } from '../../v1/operations'

export default defineEventHandler((event) => {
  const auth = requireApiAuth(event)
  return getWorkload(useDb(), auth)
})
