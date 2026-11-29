import { defineEventHandler, readValidatedBody, setResponseStatus } from 'nuxt/server'
import { v1PlanningParamsSchema, v1RetroCardSchema } from '#shared/schemas/v1'
import { addRetroCard } from '../../../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { key, name } = readValidatedParams(event, v1PlanningParamsSchema)
  const input = await readValidatedBody(event, v1RetroCardSchema)
  const retro = await addRetroCard(useDb(), auth, key, name, input)
  setResponseStatus(event, 201)
  return retro
})
