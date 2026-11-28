import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { v1TaskLinkSchema, v1TaskRefParamsSchema } from '#shared/schemas/v1'
import { relateTask } from '../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { ref } = readValidatedParams(event, v1TaskRefParamsSchema)
  const { task } = await readValidatedBody(event, v1TaskLinkSchema)
  return relateTask(useDb(), auth, ref, task)
})
