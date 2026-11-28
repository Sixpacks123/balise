import { defineEventHandler } from 'nuxt/server'
import { v1EpicParamsSchema } from '#shared/schemas/v1'
import { getEpic } from '../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { epic } = readValidatedParams(event, v1EpicParamsSchema)
  return getEpic(useDb(), auth, epic)
})
