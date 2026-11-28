import { defineEventHandler } from 'nuxt/server'
import { listProjects } from '../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  return listProjects(useDb(), auth)
})
