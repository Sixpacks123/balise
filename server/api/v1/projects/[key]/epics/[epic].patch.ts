import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { v1EpicParamsSchema, v1UpdateEpicSchema } from '#shared/schemas/v1'
import { updateEpic } from '../../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { key, epic } = readValidatedParams(event, v1EpicParamsSchema)
  const input = await readValidatedBody(event, v1UpdateEpicSchema)
  return updateEpic(useDb(), auth, key, epic, input)
})
