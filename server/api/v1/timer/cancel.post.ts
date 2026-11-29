import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { cancelTimer } from '../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  await cancelTimer(useDb(), auth)
  setResponseStatus(event, 204)
})
